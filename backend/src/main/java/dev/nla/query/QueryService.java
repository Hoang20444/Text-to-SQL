package dev.nla.query;

import dev.nla.ai.AiClient;
import dev.nla.common.ApiException;
import dev.nla.common.Errors;
import dev.nla.common.Json;
import dev.nla.common.Page;
import dev.nla.common.Requests;
import dev.nla.modelprovider.ModelProviderService;
import dev.nla.registry.CatalogService;
import dev.nla.registry.RelationshipCardinality;
import dev.nla.store.Store;
import dev.nla.warehouse.*;
import dev.nla.warehouse.Adapters;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Question -> AI candidate SQL -> SQL guard (AST, table/column allowlist, dialect) -> bounded
 * execution -> query history (T-1.3.2, guard and deadline T-2.2.1). Python never executes SQL; Java
 * re-authorizes before using the reader credential.
 */
@Service
public class QueryService {
  private final Store store;
  private final CatalogService catalog;
  private final Adapters adapters;
  private final AiClient ai;
  private final SqlGuard guard;
  private final ModelProviderService providers;
  private final RelationshipCardinality cardinality;
  private final QueryAdmission admission;

  public QueryService(
      Store s,
      CatalogService c,
      Adapters a,
      AiClient ai,
      SqlGuard guard,
      ModelProviderService providers,
      RelationshipCardinality cardinality,
      QueryAdmission admission) {
    store = s;
    catalog = c;
    adapters = a;
    this.ai = ai;
    this.guard = guard;
    this.providers = providers;
    this.cardinality = cardinality;
    this.admission = admission;
  }

  public Map<String, Object> run(Map<String, Object> b) {
    Requests.fields(
        b, Set.of("warehouseId", "datasetId", "question", "mode", "providerId", "followUpQueryId"));
    Requests.required(b, "warehouseId", "datasetId", "question");
    String question = Json.str(b, "question").strip();
    if (question.codePointCount(0, question.length()) > 1000)
      throw ApiException.bad("Câu hỏi tối đa 1000 ký tự.");
    String mode = Json.str(b, "mode");
    if (mode.isBlank()) mode = "AUTO";
    if (!Set.of("AUTO", "API", "DETERMINISTIC").contains(mode))
      throw ApiException.bad("Mode không hợp lệ.");
    if (b.containsKey("providerId")
        && (!"API".equals(mode)
            || !(b.get("providerId") instanceof String providerId)
            || providerId.isBlank()
            || providerId.length() > 100))
      throw ApiException.bad("Chỉ chế độ API nhận providerId hợp lệ; AUTO dùng provider mặc định.");
    var w = store.warehouse(Json.str(b, "warehouseId"));
    var d = store.dataset(Json.str(b, "datasetId"));
    if (!w.get("warehouseId").equals(d.get("warehouseId")))
      throw ApiException.bad("Dataset không thuộc warehouse.");
    if (!Json.str(w, "status").equals("ACTIVE") || !Json.str(d, "status").equals("ACTIVE"))
      throw new ApiException(
          HttpStatus.CONFLICT, "DATASET_UNAVAILABLE", "Warehouse hoặc dataset không hoạt động.");
    var previous =
        b.containsKey("followUpQueryId") ? followUpParent(b.get("followUpQueryId"), d) : null;
    String aiQuestion =
        previous == null ? question : followUpQuestion(chainQuestions(previous), question);
    // Admission after request checks, before history, AI or warehouse work (T-6.3.1).
    try (var lease = admission.enter()) {
      return execute(w, d, question, aiQuestion, mode, Json.str(b, "providerId"), previous);
    }
  }

  static final String PREVIOUS_LABEL = "Previous question context: ";
  static final String FOLLOW_UP_LABEL = "Follow-up question: ";
  static final int MAX_CHAIN = 10;

  /**
   * The questions of the conversation up to and including {@code parent}, oldest first. The walk
   * follows {@code followUpQueryId} links and stops at the first query that is gone, no longer
   * visible or from another dataset, and after {@link #MAX_CHAIN} turns.
   */
  private List<String> chainQuestions(Map<String, Object> parent) {
    var questions = new ArrayDeque<String>();
    var current = parent;
    while (current != null && questions.size() < MAX_CHAIN) {
      questions.addFirst(Json.str(current, "question"));
      String earlier = Json.str(current, "followUpQueryId");
      Map<String, Object> next = null;
      if (!earlier.isBlank()) {
        try {
          next = stored(earlier);
        } catch (ApiException gone) {
          next = null;
        }
        if (next != null && !Json.str(next, "datasetId").equals(Json.str(parent, "datasetId")))
          next = null;
      }
      current = next;
    }
    return List.copyOf(questions);
  }

  /**
   * The question sent to the AI for a follow-up, in the format the AI service reads (T-4.2.1,
   * semantic-workbench.md §5): earlier questions of the chain become the previous context and the
   * user's short question stays last. Python accepts at most 1000 characters, so the oldest turns
   * are dropped first; when even the direct parent does not fit the request is rejected.
   */
  static String followUpQuestion(List<String> chain, String question) {
    for (int first = 0; first < chain.size(); first++) {
      String composed =
          PREVIOUS_LABEL
              + String.join("; ", chain.subList(first, chain.size()))
              + "\n"
              + FOLLOW_UP_LABEL
              + question;
      if (composed.codePointCount(0, composed.length()) <= 1000) return composed;
    }
    throw ApiException.bad(
        "Câu hỏi nối tiếp cùng câu trước vượt quá 1000 ký tự; hãy rút gọn câu hỏi.");
  }

  /**
   * The query a follow-up builds on (T-4.2.2, US-4.2 AC2). It must be visible to the caller like
   * {@code GET /query/{id}}, belong to the same dataset and have succeeded; all checks happen
   * before a history record exists.
   */
  private Map<String, Object> followUpParent(Object value, Map<String, Object> dataset) {
    if (!(value instanceof String id) || id.isBlank() || id.length() > 200)
      throw ApiException.bad("followUpQueryId phải là queryId hợp lệ.");
    var parent = stored(id);
    if (!Json.str(parent, "datasetId").equals(Json.str(dataset, "datasetId")))
      throw ApiException.bad("Chỉ hỏi nối tiếp trong cùng tập dữ liệu với câu trước.");
    if (!"SUCCESS".equals(parent.get("status")))
      throw ApiException.bad("Chỉ hỏi nối tiếp từ câu hỏi đã chạy thành công.");
    return parent;
  }

  private Map<String, Object> execute(
      Map<String, Object> w,
      Map<String, Object> d,
      String question,
      String aiQuestion,
      String mode,
      String providerId,
      Map<String, Object> previous) {
    long start = System.nanoTime();
    var q = newQuery(w, d, question, mode.equals("DETERMINISTIC") ? "DETERMINISTIC" : "API");
    if (previous != null) q.put("followUpQueryId", previous.get("queryId"));
    store.putQuery(q);
    QueryDeadline.start();
    try {
      var context = catalog.context(Json.str(d, "datasetId"));
      var request =
          Json.obj(
              "correlationId",
              Json.str(q, "correlationId"),
              "warehouseId",
              w.get("warehouseId"),
              "datasetId",
              d.get("datasetId"),
              "sqlDialect",
              w.get("engine"),
              "question",
              aiQuestion,
              "semanticContext",
              context);
      if (!"DETERMINISTIC".equals(mode)) {
        // The chosen profile's config (with its decrypted key) goes only to the private
        // AI call;
        // history keeps a key-free snapshot of which provider answered.
        var provider =
            providerId.isBlank() ? providers.selectDefault() : providers.select(providerId);
        q.put("provider", provider.snapshot());
        provider.apply(request);
      }
      var candidate = ai.generate(request, mode);
      QueryDeadline.check();
      q.put("model", candidate.get("model"));
      q.put("candidateSql", candidate.get("sql"));
      for (String field : List.of("selectedMetrics", "selectedDimensions")) {
        String category = field.equals("selectedMetrics") ? "metrics" : "dimensions";
        Set<String> names = new HashSet<>();
        Json.objects(context.get(category)).forEach(x -> names.add(Json.str(x, "name")));
        if (!names.containsAll((List<?>) candidate.get(field)))
          throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              "SQL_VALIDATION_ERROR",
              "AI chọn metric hoặc dimension ngoài semantic context.");
      }
      var validated =
          guard.validate(
              Json.str(candidate, "sql"),
              Json.str(w, "engine"),
              Json.objects(context.get("tables")));
      String sql = validated.sql();
      q.put("generatedSql", sql);
      q.put("sourceTables", validated.sourceTables());
      // The AI call can outlive a grant revocation or registry change: re-check
      // before running.
      var currentWarehouse = store.warehouse(Json.str(w, "warehouseId"));
      var currentDataset = store.dataset(Json.str(d, "datasetId"));
      if (!w.equals(currentWarehouse) || !d.equals(currentDataset))
        throw new ApiException(
            HttpStatus.CONFLICT,
            "SCHEMA_MISMATCH",
            "Warehouse hoặc cấu hình dataset đã thay đổi; chạy lại với metadata hiện tại.");
      QueryDeadline.check();
      var result = runReadOnly(w, sql, Integer.MAX_VALUE);
      QueryDeadline.check();
      q.put("result", result);
      // The AI only suggests a chart; Java decides it from the real columns (T-4.3.2).
      q.put("chart", ChartSpecs.decide(candidate.get("chartRecommendation"), result));
      q.put("explanation", candidate.get("explanation"));
      q.put("assumptions", candidate.get("assumptions"));
      q.put("selectedMetrics", candidate.get("selectedMetrics"));
      q.put("selectedDimensions", candidate.get("selectedDimensions"));
      q.put("status", "SUCCESS");
    } catch (Exception e) {
      recordFailure(q, w, e);
    } finally {
      QueryDeadline.clear();
    }
    return finish(q, start);
  }

  /**
   * Structured semantic query (T-3.1.2, AC3): the user picks metric and dimension names, the
   * compiler builds SQL from the validated model, and no LLM is called. The SQL still passes the
   * same AST guard and bounded read-only execution as AI candidates, and is stored in history.
   */
  public Map<String, Object> runSemantic(String datasetId, Map<String, Object> b) {
    Requests.fields(b, Set.of("metrics", "dimensions", "filters", "limit"));
    var metrics = names(b.get("metrics"), "metrics", 1, 10);
    var dimensions = names(b.get("dimensions"), "dimensions", 0, 5);
    var filters = filters(b.get("filters"));
    int limit = 1000;
    if (b.containsKey("limit")) {
      if (!(b.get("limit") instanceof Integer value) || value < 1 || value > 1000)
        throw ApiException.bad("limit phải là số nguyên từ 1 đến 1000.");
      limit = value;
    }
    var d = store.dataset(datasetId);
    var w = store.warehouse(Json.str(d, "warehouseId"));
    if (!Json.str(w, "status").equals("ACTIVE") || !Json.str(d, "status").equals("ACTIVE"))
      throw new ApiException(
          HttpStatus.CONFLICT, "DATASET_UNAVAILABLE", "Warehouse hoặc dataset không hoạt động.");
    // Selection errors (unknown name, incompatible dimension, unsafe join) are request errors:
    // they are returned directly and do not create a history entry.
    var context = catalog.context(datasetId);
    String engine = Json.str(w, "engine");
    var compiled =
        new SemanticCompiler(engine, adapters.get(w)::quoteIdentifier)
            .compile(context, metrics, dimensions, filters);
    String question =
        "Chỉ số: "
            + String.join(", ", metrics)
            + (dimensions.isEmpty() ? "" : " | Chiều: " + String.join(", ", dimensions))
            + (filters.isEmpty() ? "" : " | Lọc: " + filters.size() + " điều kiện");
    try (var lease = admission.enter()) {
      QueryDeadline.start();
      try {
        return runCompiled(w, d, context, compiled, question, limit, false);
      } finally {
        QueryDeadline.clear();
      }
    }
  }

  Map<String, Object> runCompiled(
      Map<String, Object> w,
      Map<String, Object> d,
      Map<String, Object> context,
      SemanticCompiler.Compiled compiled,
      String question,
      int limit,
      boolean report) {
    QueryDeadline.check();
    cardinality.verify(w, Json.objects(context.get("tables")), compiled.relationships());
    QueryDeadline.check();
    String engine = Json.str(w, "engine");
    long start = System.nanoTime();
    var q = newQuery(w, d, question, "SEMANTIC");
    q.put("model", "semantic-compiler");
    store.putQuery(q);
    try {
      q.put("candidateSql", compiled.sql());
      var validated = guard.validate(compiled.sql(), engine, Json.objects(context.get("tables")));
      q.put("generatedSql", validated.sql());
      q.put("sourceTables", validated.sourceTables());
      q.put("selectedMetrics", compiled.metrics());
      q.put("selectedDimensions", compiled.dimensions());
      QueryDeadline.check();
      var result = runReadOnly(w, validated.sql(), limit, report ? q : null);
      QueryDeadline.check();
      describeCompiledResult(result, context, compiled);
      q.put("result", result);
      q.put(
          "chart",
          ChartSpecs.decide(
              ChartSpecs.suggest(compiled.metrics(), compiled.dimensions(), result), result));
      q.put("status", "SUCCESS");
    } catch (Exception e) {
      recordFailure(q, w, e);
    }
    return finish(q, start);
  }

  /** Match units only when the compiler can tie a selected alias to its approved formula. */
  private static void describeCompiledResult(
      Map<String, Object> result, Map<String, Object> context, SemanticCompiler.Compiled compiled) {
    var units = new HashMap<String, String>();
    for (var metric : Json.objects(context.get("metrics"))) {
      String name = Json.str(metric, "name");
      if (compiled.metrics().contains(name)) units.put(name, Json.str(metric, "unit").strip());
    }
    for (var column : Json.objects(result.get("columns"))) {
      String name = Json.str(column, "name");
      if (units.containsKey(name)) {
        column.put("semanticRole", "METRIC");
        if (!units.get(name).isBlank()) column.put("unit", units.get(name));
      } else if (compiled.dimensions().contains(name)
          && !"TIME".equals(column.get("semanticRole"))) {
        column.put("semanticRole", "DIMENSION");
      }
    }
  }

  private static final Set<String> FILTER_OPERATORS =
      Set.of("EQ", "NE", "GT", "GTE", "LT", "LTE", "CONTAINS", "IS_NULL", "IS_NOT_NULL");

  /** Up to 10 {dimension, operator, value?}; values are literals, never SQL. */
  private static List<Map<String, Object>> filters(Object value) {
    if (value == null) return List.of();
    if (!(value instanceof List<?> list) || list.size() > 10)
      throw ApiException.bad("filters phải là danh sách tối đa 10 điều kiện.");
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?>)) throw ApiException.bad("Điều kiện lọc không hợp lệ.");
      var filter = Json.map(item);
      Requests.fields(filter, Set.of("dimension", "operator", "value"));
      Requests.required(filter, "dimension", "operator");
      String operator = Json.str(filter, "operator");
      if (!FILTER_OPERATORS.contains(operator))
        throw ApiException.bad("Toán tử lọc không hợp lệ: " + operator);
      boolean needsValue = !operator.startsWith("IS_");
      if (needsValue == (filter.get("value") == null))
        throw ApiException.bad(
            needsValue
                ? "Toán tử " + operator + " cần value."
                : "IS_NULL/IS_NOT_NULL không nhận value.");
      if (filter.get("value") instanceof String text && text.length() > 500)
        throw ApiException.bad("Giá trị lọc tối đa 500 ký tự.");
      result.add(filter);
    }
    return result;
  }

  static List<String> names(Object value, String field, int min, int max) {
    if (value == null && min == 0) return List.of();
    if (!(value instanceof List<?> list)
        || list.size() < min
        || list.size() > max
        || list.stream().anyMatch(x -> !(x instanceof String s) || s.isBlank() || s.length() > 200))
      throw ApiException.bad(field + " phải là danh sách từ " + min + " đến " + max + " tên.");
    return list.stream().map(String.class::cast).toList();
  }

  /** A RUNNING query record; history, result and export read the same shape for every mode. */
  private Map<String, Object> newQuery(
      Map<String, Object> w, Map<String, Object> d, String question, String executionMode) {
    String now = Instant.now().toString();
    return Json.obj(
        "queryId",
        Json.id("qry"),
        "correlationId",
        Errors.correlation(),
        "warehouseId",
        w.get("warehouseId"),
        "datasetId",
        d.get("datasetId"),
        "engine",
        w.get("engine"),
        "question",
        question,
        "status",
        "RUNNING",
        "model",
        null,
        "provider",
        null,
        "executionMode",
        executionMode,
        "semanticVersion",
        d.get("semanticVersion"),
        "schemaVersion",
        d.get("schemaVersion"),
        "latencyMs",
        null,
        "createdAt",
        now,
        "completedAt",
        null,
        "candidateSql",
        null,
        "generatedSql",
        null,
        "sqlDialect",
        w.get("engine"),
        "followUpQueryId",
        null,
        "explanation",
        null,
        "assumptions",
        List.of(),
        "selectedMetrics",
        List.of(),
        "selectedDimensions",
        List.of(),
        "sourceTables",
        List.of(),
        "result",
        null,
        "chart",
        null,
        "error",
        null,
        "owner",
        store.actor());
  }

  /** Executes validated SQL with the reader credential under the platform row/byte/time limits. */
  private Map<String, Object> runReadOnly(Map<String, Object> w, String sql, int rowLimit)
      throws SQLException {
    return runReadOnly(w, sql, rowLimit, null);
  }

  private Map<String, Object> runReadOnly(
      Map<String, Object> w, String sql, int rowLimit, Map<String, Object> reportQuery)
      throws SQLException {
    var limits = Json.map(store.settings().get("limits"));
    var adapter = adapters.get(w);
    int maxRows = Math.min(rowLimit, ((Number) limits.get("maxRows")).intValue());
    String password = adapters.password(store.credential(Json.str(w, "warehouseId")));
    int maxBytes = ((Number) limits.get("maxBytes")).intValue();
    int timeout =
        QueryDeadline.seconds(
            Math.max(1, ((Number) limits.get("statementTimeoutMs")).intValue() / 1000));
    if (reportQuery == null) {
      return adapter.executeReadOnlyQuery(w, password, sql, maxRows, maxBytes, timeout);
    }
    var executed = adapter.executeCompiledQuery(w, password, sql, maxRows, maxBytes, timeout);
    reportQuery.put("executedSql", executed.sql());
    return executed.result();
  }

  /** Maps a failure to the query status and a safe error body; driver messages never leak. */
  private void recordFailure(Map<String, Object> q, Map<String, Object> w, Exception failure) {
    String id = Json.str(q, "queryId");
    if (failure instanceof ApiException e) {
      q.put("status", terminalStatus(e.code));
      q.put("error", Errors.body(e.code, e.getMessage(), Json.obj("queryId", id)));
    } else if (failure instanceof SQLException e) {
      org.slf4j.LoggerFactory.getLogger(QueryService.class)
          .warn(
              "Query failure engine={} SQLState={} vendorCode={} type={}",
              w.get("engine"),
              e.getSQLState(),
              e.getErrorCode(),
              e.getClass().getSimpleName());
      boolean timeout = e instanceof SQLTimeoutException || "57014".equals(e.getSQLState());
      q.put("status", timeout ? "TIMEOUT" : "QUERY_ERROR");
      q.put(
          "error",
          Errors.body(
              timeout ? "QUERY_TIMEOUT" : "QUERY_ERROR",
              timeout
                  ? "Truy vấn hết thời gian xử lý."
                  : "Không thực thi được truy vấn trên warehouse.",
              Json.obj("queryId", id)));
    } else {
      q.put("status", "QUERY_ERROR");
      q.put(
          "error",
          Errors.body("QUERY_ERROR", "Không xử lý được truy vấn.", Json.obj("queryId", id)));
    }
  }

  private Map<String, Object> finish(Map<String, Object> q, long start) {
    q.put("completedAt", Instant.now().toString());
    q.put("latencyMs", (System.nanoTime() - start) / 1000000);
    store.putQuery(q);
    store.audit("QUERY_" + q.get("status"), Json.str(q, "queryId"));
    return publicQuery(q);
  }

  /** Query terminal status for an error code, as listed in docs/contracts/errors.md. */
  static String terminalStatus(String code) {
    if (code.equals("SQL_SECURITY_ERROR")
        || Set.of("UNSUPPORTED_QUESTION", "INSUFFICIENT_CONTEXT", "LOW_CONFIDENCE").contains(code))
      return "REJECTED";
    if (code.equals("QUERY_TIMEOUT")) return "TIMEOUT";
    if (Set.of(
            "SQL_VALIDATION_ERROR",
            "SQL_DIALECT_ERROR",
            "SEMANTIC_MODEL_INVALID",
            "SCHEMA_MISMATCH",
            "DATASET_UNAVAILABLE")
        .contains(code)) return "VALIDATION_ERROR";
    return "QUERY_ERROR";
  }

  /** A query is visible to its owner, or to ADMIN, while the warehouse is still accessible. */
  public Map<String, Object> stored(String id) {
    var q = store.get("query_history", id);
    store.authorize(Json.str(q, "warehouseId"));
    if (!store.admin() && !Json.str(q, "owner").equals(store.actor()))
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Không có quyền xem truy vấn.");
    return q;
  }

  public Map<String, Object> get(String id) {
    return publicQuery(stored(id));
  }

  public Map<String, Object> result(String id, Map<String, String> p) {
    var q = stored(id);
    if (Instant.parse(Json.str(q, "createdAt")).isBefore(Instant.now().minus(Duration.ofHours(24))))
      throw new ApiException(HttpStatus.GONE, "RESULT_EXPIRED", "Snapshot đã hết hạn lưu trữ.");
    var full = Json.map(q.get("result"));
    if (full.isEmpty())
      throw new ApiException(HttpStatus.CONFLICT, "QUERY_ERROR", "Query không có snapshot.");
    int page = Page.number(p, "page", 1, 1000000), size = Page.number(p, "pageSize", 20, 100);
    var rows = Json.objects(full.get("rows"));
    String search = p.getOrDefault("search", "").toLowerCase(Locale.ROOT);
    rows =
        rows.stream()
            .filter(row -> Json.write(row).toLowerCase(Locale.ROOT).contains(search))
            .toList();
    if (p.containsKey("sort") && !p.get("sort").isBlank()) {
      String sort = p.get("sort");
      var col =
          Json.objects(full.get("columns")).stream()
              .filter(c -> sort.equals(c.get("name")))
              .findFirst()
              .orElseThrow(() -> ApiException.bad("Cột sort không hợp lệ."));
      Comparator<Map<String, Object>> cmp =
          (a, b) -> {
            Object x = a.get(sort), y = b.get(sort);
            if (x == null) return y == null ? 0 : 1;
            if (y == null) return -1;
            if (Set.of("INTEGER", "BIGINT", "DECIMAL", "FLOAT").contains(col.get("dataType")))
              return new java.math.BigDecimal(x.toString())
                  .compareTo(new java.math.BigDecimal(y.toString()));
            return x.toString().compareTo(y.toString());
          };
      String direction = p.getOrDefault("direction", "ASC");
      if (!Set.of("ASC", "DESC").contains(direction))
        throw ApiException.bad("Direction không hợp lệ.");
      if (direction.equals("DESC")) cmp = cmp.reversed();
      rows = rows.stream().sorted(cmp).toList();
    }
    var result = new LinkedHashMap<>(full);
    result.put("rows", rows.stream().skip((long) (page - 1) * size).limit(size).toList());
    result.put("page", page);
    result.put("pageSize", size);
    result.put("returnedRowCount", rows.size());
    return result;
  }

  public Map<String, Object> publicQuery(Map<String, Object> stored) {
    var q = new LinkedHashMap<>(stored);
    q.remove("owner");
    try {
      addDrift(q, store.dataset(Json.str(stored, "datasetId")));
    } catch (ApiException unavailable) {
      if (unavailable.status != HttpStatus.NOT_FOUND) throw unavailable;
      addDrift(q, Map.of());
    }
    // History written before T-4.2.2 has no link; it is not a follow-up.
    q.putIfAbsent("followUpQueryId", null);
    if (q.get("result") != null) {
      var full = Json.map(q.get("result"));
      var page = new LinkedHashMap<>(full);
      page.put("rows", Json.objects(full.get("rows")).stream().limit(20).toList());
      page.put("pageSize", 20);
      q.put("result", page);
    }
    return q;
  }

  private static void addDrift(Map<String, Object> query, Map<String, Object> dataset) {
    String snapshotSchema = Json.str(query, "schemaVersion");
    String snapshotSemantic = Json.str(query, "semanticVersion");
    String schema = Json.str(dataset, "schemaVersion");
    String semantic = Json.str(dataset, "semanticVersion");
    query.put(
        "versionDrift",
        Json.obj(
            "schemaChanged",
            !snapshotSchema.isBlank() && !schema.isBlank() && !snapshotSchema.equals(schema),
            "semanticChanged",
            !snapshotSemantic.isBlank()
                && !semantic.isBlank()
                && !snapshotSemantic.equals(semantic),
            "currentSchemaVersion",
            schema.isBlank() ? null : schema,
            "currentSemanticVersion",
            semantic.isBlank() ? null : semantic));
  }

  public List<Map<String, Object>> history() {
    var current = new HashMap<String, Map<String, Object>>();
    store.all("dataset").forEach(dataset -> current.put(Json.str(dataset, "datasetId"), dataset));
    return store.all("query_history").stream()
        .filter(
            q -> {
              try {
                stored(Json.str(q, "queryId"));
                return true;
              } catch (ApiException e) {
                return false;
              }
            })
        .map(
            q -> {
              var out = new LinkedHashMap<>(q);
              out.putIfAbsent("followUpQueryId", null);
              addDrift(out, current.getOrDefault(Json.str(out, "datasetId"), Map.of()));
              for (String key :
                  List.of(
                      "generatedSql",
                      "candidateSql",
                      "result",
                      "chart",
                      "error",
                      "owner",
                      "assumptions",
                      "selectedMetrics",
                      "selectedDimensions",
                      "sourceTables",
                      "explanation",
                      "completedAt",
                      "sqlDialect")) out.remove(key);
              out.put(
                  "rowCount",
                  q.get("result") == null
                      ? null
                      : Json.map(q.get("result")).get("returnedRowCount"));
              return (Map<String, Object>) out;
            })
        .toList();
  }
}
