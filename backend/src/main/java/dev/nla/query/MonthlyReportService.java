package dev.nla.query;

import dev.nla.common.ApiException;
import dev.nla.common.Errors;
import dev.nla.common.Json;
import dev.nla.common.Requests;
import dev.nla.registry.CatalogService;
import dev.nla.store.Store;
import dev.nla.warehouse.Adapters;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Runs explicitly confirmed, versioned report selections through the normal query executor. */
@Service
public class MonthlyReportService {
  private static final String KIND = "MONTHLY_REPORT";
  private static final int ROW_LIMIT = 100;

  private final Store store;
  private final Adapters adapters;
  private final CatalogService catalog;
  private final QueryService queries;
  private final QueryAdmission admission;

  public MonthlyReportService(
      Store store,
      Adapters adapters,
      CatalogService catalog,
      QueryService queries,
      QueryAdmission admission) {
    this.store = store;
    this.adapters = adapters;
    this.catalog = catalog;
    this.queries = queries;
    this.admission = admission;
  }

  private record Input(
      String question,
      String metric,
      String time,
      String schemaVersion,
      String semanticVersion,
      List<String> overview,
      List<String> breakdowns,
      List<String> adjustments,
      LocalDate referenceDate) {
    static Input read(Map<String, Object> body) {
      Requests.fields(
          body,
          Set.of(
              "question",
              "metric",
              "timeDimension",
              "schemaVersion",
              "semanticVersion",
              "overviewMetrics",
              "breakdowns",
              "adjustmentMetrics",
              "referenceDate"));
      String metric = required(body, "metric", 200);
      var overview = QueryService.names(body.get("overviewMetrics"), "overviewMetrics", 0, 3);
      var breakdowns = QueryService.names(body.get("breakdowns"), "breakdowns", 0, 4);
      var adjustments =
          QueryService.names(body.get("adjustmentMetrics"), "adjustmentMetrics", 0, 3);
      var metrics = new HashSet<String>();
      metrics.add(metric);
      if (!unique(overview, metrics)
          || !unique(adjustments, metrics)
          || !unique(breakdowns, new HashSet<>()))
        throw ApiException.bad("Không được chọn trùng metric hoặc chiều phân rã.");

      LocalDate referenceDate = null;
      if (body.containsKey("referenceDate")) {
        String date = required(body, "referenceDate", 10);
        try {
          referenceDate = LocalDate.parse(date);
          if (!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")
              || referenceDate.getYear() < 1
              || referenceDate.getYear() > 9998)
            throw ApiException.bad("referenceDate phải là ngày theo YYYY-MM-DD.");
        } catch (DateTimeException invalid) {
          throw ApiException.bad("referenceDate phải là ngày theo YYYY-MM-DD.");
        }
      }
      return new Input(
          required(body, "question", 1000),
          metric,
          required(body, "timeDimension", 200),
          required(body, "schemaVersion", 200),
          required(body, "semanticVersion", 200),
          overview,
          breakdowns,
          adjustments,
          referenceDate);
    }
  }

  private record Section(
      String id,
      String kind,
      List<String> metrics,
      String dimension,
      List<SemanticCompiler.Compiled> statements) {}

  public Map<String, Object> run(String datasetId, Map<String, Object> body) {
    var input = Input.read(body);
    try (var lease = admission.enter()) {
      QueryDeadline.start();
      try {
        return execute(datasetId, input);
      } finally {
        QueryDeadline.clear();
      }
    }
  }

  private Map<String, Object> execute(String datasetId, Input input) {
    var dataset = store.dataset(datasetId);
    var warehouse = store.warehouse(Json.str(dataset, "warehouseId"));
    checkVersion(dataset, input);
    if (!"ACTIVE".equals(dataset.get("status")) || !"ACTIVE".equals(warehouse.get("status")))
      throw new ApiException(
          HttpStatus.CONFLICT, "DATASET_UNAVAILABLE", "Warehouse hoặc dataset không hoạt động.");

    var context = catalog.context(datasetId);
    checkVersion(store.dataset(datasetId), input);
    var tz = zone(context);
    var today = input.referenceDate() == null ? LocalDate.now(tz) : input.referenceDate();
    var month = YearMonth.from(today);
    var start = month.atDay(1);
    var end = month.plusMonths(1).atDay(1);
    String engine = Json.str(warehouse, "engine");
    var dimensions = Json.objects(context.get("dimensions"));
    var time = named(dimensions, input.time());
    verifyCalendarColumn(warehouse, time);
    for (String name : input.breakdowns()) {
      if (Set.of("DATE", "TIMESTAMP").contains(Json.str(named(dimensions, name), "dataType")))
        throw ApiException.bad("Chiều phân rã không thể là một cột thời gian.");
    }
    var compiler = new SemanticCompiler(engine, adapters.get(warehouse)::quoteIdentifier);
    var plan = new ArrayList<Section>();
    var overview = new ArrayList<String>();
    overview.add(input.metric());
    overview.addAll(input.overview());
    plan.add(
        section(
            "overview", "OVERVIEW", overview, null, input.time(), start, end, compiler, context));
    for (int i = 0; i < input.breakdowns().size(); i++) {
      plan.add(
          section(
              "breakdown-" + (i + 1),
              "BREAKDOWN",
              List.of(input.metric()),
              input.breakdowns().get(i),
              input.time(),
              start,
              end,
              compiler,
              context));
    }
    plan.add(
        section(
            "trend",
            "TREND",
            List.of(input.metric()),
            input.time(),
            input.time(),
            start,
            end,
            compiler,
            context));
    if (!input.adjustments().isEmpty()) {
      plan.add(
          section(
              "adjustments",
              "ADJUSTMENT",
              input.adjustments(),
              null,
              input.time(),
              start,
              end,
              compiler,
              context));
    }

    var definitions = new ArrayList<Map<String, Object>>();
    var metricNames = new ArrayList<>(overview);
    metricNames.addAll(input.adjustments());
    var catalogMetrics = Json.objects(context.get("metrics"));
    for (var name : metricNames) {
      var metric = named(catalogMetrics, name);
      definitions.add(
          Json.obj(
              "name",
              name,
              "description",
              Json.str(metric, "description"),
              "expression",
              Json.str(metric, "expression"),
              "unit",
              Json.str(metric, "unit")));
    }

    String id = Json.id("report");
    String createdAt = Instant.now().toString();
    List<Map<String, Object>> results = new ArrayList<>();
    int successes = 0;
    int attempts = 0;
    for (var part : plan) {
      List<String> queryIds = new ArrayList<>();
      List<Map<String, Object>> errors = new ArrayList<>();
      for (var statement : part.statements()) {
        attempts++;
        try {
          checkVersion(store.dataset(datasetId), input);
          var query =
              queries.runCompiled(
                  warehouse, dataset, context, statement, input.question(), ROW_LIMIT, true);
          queryIds.add(Json.str(query, "queryId"));
          if ("SUCCESS".equals(query.get("status"))) successes++;
        } catch (ApiException failure) {
          if (failure.status == HttpStatus.FORBIDDEN || failure.status == HttpStatus.NOT_FOUND)
            throw failure;
          errors.add(
              Errors.body(
                  failure.code, failure.getMessage(), Json.obj("metrics", statement.metrics())));
        }
      }
      results.add(
          Json.obj(
              "id",
              part.id(),
              "kind",
              part.kind(),
              "dimension",
              part.dimension(),
              "dimensionLabel",
              part.dimension() == null ? null : displayLabel(named(dimensions, part.dimension())),
              "metricNames",
              part.metrics(),
              "queryIds",
              queryIds,
              "errors",
              errors));
    }
    String status = successes == attempts ? "SUCCESS" : successes == 0 ? "FAILED" : "PARTIAL";
    var report =
        Json.obj(
            "reportId",
            id,
            "createdAt",
            createdAt,
            "status",
            status,
            "owner",
            store.actor(),
            "warehouseId",
            warehouse.get("warehouseId"),
            "datasetId",
            datasetId,
            "question",
            input.question(),
            "timezone",
            tz.getId(),
            "period",
            Json.obj("startInclusive", start.toString(), "endExclusive", end.toString()),
            "metric",
            input.metric(),
            "metrics",
            definitions,
            "timeDimension",
            input.time(),
            "timeBasis",
            "DATASET_LOCAL_CALENDAR",
            "consistency",
            "PER_QUERY",
            "semanticVersion",
            input.semanticVersion(),
            "schemaVersion",
            input.schemaVersion(),
            "sections",
            results);
    store.run(id, KIND, report);
    store.audit(KIND + "_" + status, id);
    return snapshot(report);
  }

  public Map<String, Object> get(String datasetId, String reportId) {
    var report = store.run(reportId, KIND);
    if (!datasetId.equals(report.get("datasetId"))) throw ApiException.notFound();
    store.dataset(datasetId);
    if (!store.admin() && !store.actor().equals(report.get("owner")))
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Không có quyền xem báo cáo.");
    if (Instant.parse(Json.str(report, "createdAt"))
        .isBefore(Instant.now().minus(Duration.ofHours(24))))
      throw new ApiException(HttpStatus.GONE, "RESULT_EXPIRED", "Snapshot đã hết hạn lưu trữ.");
    return snapshot(report);
  }

  private Map<String, Object> snapshot(Map<String, Object> report) {
    var publicReport = new LinkedHashMap<>(report);
    publicReport.remove("owner");
    publicReport.remove("warehouseId");
    var metrics = Json.objects(report.get("metrics"));
    var sections = new ArrayList<Map<String, Object>>();
    for (var stored : Json.objects(report.get("sections"))) {
      var section = new LinkedHashMap<>(stored);
      var sectionQueries = new ArrayList<Map<String, Object>>();
      for (var id : QueryService.names(section.remove("queryIds"), "queryIds", 0, 4)) {
        var query = queries.get(id);
        if ("SUCCESS".equals(query.get("status"))) {
          var result = queries.result(id, Map.of("pageSize", Integer.toString(ROW_LIMIT)));
          var columns = new ArrayList<Map<String, Object>>();
          for (var existing : Json.objects(result.get("columns"))) {
            var column = new LinkedHashMap<>(existing);
            String name = Json.str(column, "name");
            var metric = metrics.stream().filter(m -> name.equals(m.get("name"))).findFirst();
            if (metric.isPresent()) {
              column.put("semanticRole", "METRIC");
              column.put("label", displayLabel(metric.get()));
              String unit = Json.str(metric.get(), "unit");
              if (!unit.isBlank()) column.put("unit", unit);
            } else {
              column.put(
                  "semanticRole", "TREND".equals(section.get("kind")) ? "TIME" : "DIMENSION");
              if (name.equals(section.get("dimension")) && section.get("dimensionLabel") != null)
                column.put("label", section.get("dimensionLabel"));
            }
            columns.add(column);
          }
          result.put("columns", columns);
          query.put("result", result);
        }
        sectionQueries.add(query);
      }
      section.put("queries", sectionQueries);
      sections.add(section);
    }
    publicReport.put("sections", sections);
    return publicReport;
  }

  private static Section section(
      String id,
      String kind,
      List<String> metrics,
      String dimension,
      String time,
      LocalDate start,
      LocalDate end,
      SemanticCompiler compiler,
      Map<String, Object> context) {
    var window = new SemanticCompiler.CalendarWindow(time, start, end, kind.equals("TREND"));
    var group = dimension == null ? List.<String>of() : List.of(dimension);
    var statements =
        metrics.stream()
            .map(metric -> compiler.compile(context, List.of(metric), group, List.of(), window))
            .toList();
    return new Section(id, kind, List.copyOf(metrics), dimension, statements);
  }

  private void verifyCalendarColumn(Map<String, Object> warehouse, Map<String, Object> dimension) {
    var type = Json.str(dimension, "dataType");
    if (!Set.of("DATE", "TIMESTAMP").contains(type)) throw unsupportedTime();
    var table = Json.map(dimension.get("table"));
    var adapter = adapters.get(warehouse);
    QueryDeadline.check();
    try (var connection =
        adapter.connect(
            warehouse, adapters.password(store.credential(Json.str(warehouse, "warehouseId"))))) {
      String nativeType =
          adapter
              .discoverColumnType(
                  connection,
                  Json.str(table, "schema"),
                  Json.str(table, "name"),
                  Json.str(dimension, "column"))
              .orElse("");
      if (!calendarType(Json.str(warehouse, "engine"), nativeType)) throw unsupportedTime();
    } catch (SQLException error) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "WAREHOUSE_CONNECTION_ERROR",
          "Không đọc được kiểu dữ liệu của cột ngày.");
    }
    QueryDeadline.check();
  }

  static boolean calendarType(String engine, String nativeType) {
    String name = nativeType.toUpperCase(Locale.ROOT);
    return switch (engine) {
      case "POSTGRESQL" ->
          Set.of("DATE", "TIMESTAMP", "TIMESTAMP WITHOUT TIME ZONE").contains(name);
      case "MYSQL" -> Set.of("DATE", "DATETIME").contains(name);
      case "SQL_SERVER" -> Set.of("DATE", "DATETIME", "DATETIME2", "SMALLDATETIME").contains(name);
      default -> false;
    };
  }

  private static ApiException unsupportedTime() {
    return new ApiException(
        HttpStatus.BAD_REQUEST,
        "REPORT_TIME_TYPE_UNSUPPORTED",
        "Chọn cột ngày hoặc giờ địa phương của dataset. Cột UTC/offset cần được chuẩn hoá trước.");
  }

  private static ZoneId zone(Map<String, Object> context) {
    try {
      return ZoneId.of(Json.str(context, "timezone"));
    } catch (DateTimeException invalid) {
      throw new ApiException(
          HttpStatus.CONFLICT,
          "SEMANTIC_MODEL_INVALID",
          "Cần cấu hình múi giờ hợp lệ trong lớp ngữ nghĩa.");
    }
  }

  private static void checkVersion(Map<String, Object> dataset, Input input) {
    if (!input.schemaVersion().equals(dataset.get("schemaVersion"))
        || !input.semanticVersion().equals(dataset.get("semanticVersion")))
      throw new ApiException(
          HttpStatus.CONFLICT,
          "REPORT_VERSION_CHANGED",
          "Schema hoặc lớp ngữ nghĩa đã đổi. Tải lại cấu hình trước khi chạy báo cáo.");
  }

  private static Map<String, Object> named(List<Map<String, Object>> items, String name) {
    return items.stream()
        .filter(item -> name.equals(item.get("name")))
        .findFirst()
        .orElseThrow(() -> ApiException.bad("Lựa chọn không còn trong lớp ngữ nghĩa."));
  }

  private static String displayLabel(Map<String, Object> item) {
    String description = Json.str(item, "description").strip();
    return description.isBlank() || description.length() > 64
        ? Json.str(item, "name")
        : description;
  }

  private static String required(Map<String, Object> body, String key, int length) {
    if (!(body.get(key) instanceof String value) || value.isBlank() || value.length() > length)
      throw ApiException.bad("Thiếu hoặc sai trường " + key + ".");
    return value;
  }

  private static boolean unique(List<String> values, Set<String> seen) {
    return values.stream().allMatch(seen::add);
  }
}
