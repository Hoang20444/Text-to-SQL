package dev.nla.store;

import dev.nla.common.ApiException;
import dev.nla.common.Errors;
import dev.nla.common.Json;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Repository;

/** Metadata store: registry documents kept as jsonb plus warehouse-level access grants. */
@Repository
public class Store {
  private final JdbcTemplate jdbc;

  public Store(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public JdbcTemplate jdbc() {
    return jdbc;
  }

  public String actor() {
    var a = SecurityContextHolder.getContext().getAuthentication();
    return a == null ? "anonymous" : a.getName();
  }

  public boolean admin() {
    var a = SecurityContextHolder.getContext().getAuthentication();
    return a != null
        && a.getAuthorities().stream().anyMatch(x -> x.getAuthority().equals("ROLE_ADMIN"));
  }

  /** ADMIN sees every warehouse; other roles need a resource_access grant. */
  public void authorize(String warehouse) {
    if (admin()) return;
    if (jdbc.queryForObject(
            "SELECT count(*) FROM resource_access WHERE subject=? AND warehouse_id=?",
            Integer.class,
            actor(),
            warehouse)
        == 0)
      throw new ApiException(
          HttpStatus.FORBIDDEN,
          "FORBIDDEN",
          "Không có quyền truy cập warehouse.",
          Json.obj("warehouseId", warehouse));
  }

  public boolean canAccess(String warehouse) {
    try {
      authorize(warehouse);
      return true;
    } catch (ApiException e) {
      return false;
    }
  }

  public List<Map<String, Object>> all(String table) {
    allowed(table);
    return jdbc.query(
        "SELECT document::text FROM " + table + " ORDER BY id",
        (rs, n) -> Json.read(rs.getString(1)));
  }

  public List<Map<String, Object>> warehouses() {
    return all("warehouse").stream().filter(w -> canAccess(Json.str(w, "warehouseId"))).toList();
  }

  public Map<String, Object> warehouse(String id) {
    authorize(id);
    return get("warehouse", id);
  }

  public Map<String, Object> dataset(String id) {
    var d = get("dataset", id);
    authorize(Json.str(d, "warehouseId"));
    return d;
  }

  public Map<String, Object> get(String table, String id) {
    allowed(table);
    var rows =
        jdbc.query(
            "SELECT document::text FROM " + table + " WHERE id=?",
            (rs, n) -> Json.read(rs.getString(1)),
            id);
    if (rows.isEmpty()) throw ApiException.notFound();
    return rows.getFirst();
  }

  public boolean exists(String table, String id) {
    allowed(table);
    return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE id=?", Integer.class, id)
        > 0;
  }

  public Map<String, Object> semantic(String id) {
    dataset(id);
    return Json.read(
        jdbc.queryForObject(
            "SELECT semantic_model::text FROM dataset WHERE id=?", String.class, id));
  }

  public void insertWarehouse(Map<String, Object> doc, String reference) {
    jdbc.update(
        "INSERT INTO warehouse(id,document,credential_reference) VALUES (?,?::jsonb,?)",
        doc.get("warehouseId"),
        Json.write(doc),
        reference);
  }

  public String credential(String id) {
    return jdbc.queryForObject(
        "SELECT credential_reference FROM warehouse WHERE id=?", String.class, id);
  }

  /** Writer principal used by SQL import and file ingestion (T-5.2.1); null when not set. */
  public String importUsername(String id) {
    return jdbc.queryForObject(
        "SELECT import_username FROM warehouse WHERE id=?", String.class, id);
  }

  public String importCredential(String id) {
    return jdbc.queryForObject(
        "SELECT import_credential_reference FROM warehouse WHERE id=?", String.class, id);
  }

  /** Writer principal of the transformation pipeline (T-5.2.1); null when not set. */
  public String ingestionUsername(String id) {
    return jdbc.queryForObject(
        "SELECT ingestion_username FROM warehouse WHERE id=?", String.class, id);
  }

  public String ingestionCredential(String id) {
    return jdbc.queryForObject(
        "SELECT ingestion_credential_reference FROM warehouse WHERE id=?", String.class, id);
  }

  /** Reviewed SQL import plan (T-5.1.1); expiresAt comes from the document. */
  public void saveImportPlan(
      String id, String actor, String warehouseId, String digest, Map<String, Object> document) {
    jdbc.update(
        "INSERT INTO sql_import_plan(plan_id,actor,warehouse_id,digest,document,expires_at)"
            + " VALUES (?,?,?,?,?::jsonb,?::timestamptz)",
        id,
        actor,
        warehouseId,
        digest,
        Json.write(document),
        document.get("expiresAt"));
  }

  public void removeExpiredSqlImportPlans() {
    jdbc.update("DELETE FROM sql_import_plan WHERE expires_at < now() - interval '1 day'");
  }

  /** A plan belongs to the principal that validated it. */
  public Map<String, Object> sqlImportPlan(String id, String actor) {
    var plans =
        jdbc.query(
            "SELECT digest,document::text FROM sql_import_plan WHERE plan_id=? AND actor=?",
            (rs, n) -> Map.of("digest", rs.getString(1), "document", Json.read(rs.getString(2))),
            id,
            actor);
    if (plans.isEmpty()) throw ApiException.notFound();
    return plans.getFirst();
  }

  public Map<String, Object> sqlImportRun(String id) {
    var runs =
        jdbc.query(
            "SELECT document::text FROM sql_import_run WHERE run_id=?",
            (rs, n) -> Json.read(rs.getString(1)),
            id);
    if (runs.isEmpty()) throw ApiException.notFound();
    var run = runs.getFirst();
    authorize(Json.str(run, "warehouseId"));
    return run;
  }

  /** Runs on warehouses the caller may access, newest first. */
  public List<Map<String, Object>> sqlImportRuns() {
    return jdbc
        .query(
            "SELECT document::text FROM sql_import_run ORDER BY created_at DESC, run_id",
            (rs, n) -> Json.read(rs.getString(1)))
        .stream()
        .filter(run -> canAccess(Json.str(run, "warehouseId")))
        .toList();
  }

  public Map<String, Object> existingSqlImport(String actor, String idempotencyKey) {
    var runs =
        jdbc.query(
            "SELECT request_digest,document::text FROM sql_import_run"
                + " WHERE actor=? AND idempotency_key=?",
            (rs, n) -> Map.of("digest", rs.getString(1), "document", Json.read(rs.getString(2))),
            actor,
            idempotencyKey);
    return runs.isEmpty() ? null : runs.getFirst();
  }

  /** Inserts a run or replaces its document; actor and idempotency key never change. */
  public void saveSqlImportRun(
      String id,
      String actor,
      String warehouseId,
      String idempotencyKey,
      String requestDigest,
      Map<String, Object> document) {
    jdbc.update(
        "INSERT INTO sql_import_run"
            + "(run_id,actor,warehouse_id,idempotency_key,request_digest,document)"
            + " VALUES (?,?,?,?,?,?::jsonb) ON CONFLICT(run_id) DO UPDATE SET"
            + " document=excluded.document",
        id,
        actor,
        warehouseId,
        idempotencyKey,
        requestDigest,
        Json.write(document));
  }

  /** Registered ingestion source (T-5.2.1). */
  public void insertIngestionSource(Map<String, Object> document) {
    jdbc.update(
        "INSERT INTO ingestion_source"
            + "(source_id,warehouse_id,dataset_id,source_warehouse_id,source_dataset_id,status,document)"
            + " VALUES (?,?,?,?,?,?,?::jsonb)",
        document.get("sourceId"),
        document.get("warehouseId"),
        document.get("datasetId"),
        document.get("sourceWarehouseId"),
        document.get("sourceDatasetId"),
        document.get("status"),
        Json.write(document));
  }

  public void updateIngestionSource(Map<String, Object> document) {
    jdbc.update(
        "UPDATE ingestion_source SET warehouse_id=?,dataset_id=?,source_warehouse_id=?"
            + ",source_dataset_id=?,status=?,document=?::jsonb,updated_at=now() WHERE source_id=?",
        document.get("warehouseId"),
        document.get("datasetId"),
        document.get("sourceWarehouseId"),
        document.get("sourceDatasetId"),
        document.get("status"),
        Json.write(document),
        document.get("sourceId"));
  }

  /** A source is visible only with access to both its source and its target warehouse. */
  public Map<String, Object> ingestionSource(String id) {
    var rows =
        jdbc.query(
            "SELECT document::text FROM ingestion_source WHERE source_id=?",
            (rs, n) -> Json.read(rs.getString(1)),
            id);
    if (rows.isEmpty()) throw ApiException.notFound();
    var source = rows.getFirst();
    authorize(Json.str(source, "warehouseId"));
    authorize(Json.str(source, "sourceWarehouseId"));
    return source;
  }

  public List<Map<String, Object>> ingestionSources() {
    return jdbc
        .query(
            "SELECT document::text FROM ingestion_source ORDER BY updated_at DESC,source_id",
            (rs, n) -> Json.read(rs.getString(1)))
        .stream()
        .filter(
            source ->
                canAccess(Json.str(source, "warehouseId"))
                    && canAccess(Json.str(source, "sourceWarehouseId")))
        .toList();
  }

  public void updateImportWriter(String id, String username, String reference) {
    jdbc.update(
        "UPDATE warehouse SET import_username=?,import_credential_reference=?,updated_at=now()"
            + " WHERE id=?",
        username,
        reference,
        id);
  }

  public void updateIngestionWriter(String id, String username, String reference) {
    jdbc.update(
        "UPDATE warehouse SET ingestion_username=?,ingestion_credential_reference=?,"
            + "updated_at=now() WHERE id=?",
        username,
        reference,
        id);
  }

  /** reference null keeps the stored credential reference. */
  public void updateWarehouse(Map<String, Object> doc, String reference) {
    jdbc.update(
        "UPDATE warehouse SET"
            + " document=?::jsonb,credential_reference=coalesce(?,credential_reference),updated_at=now()"
            + " WHERE id=?",
        Json.write(doc),
        reference,
        doc.get("warehouseId"));
  }

  public void run(String id, String kind, Map<String, Object> document) {
    jdbc.update(
        "INSERT INTO operation_run(id,kind,document) VALUES (?,?,?::jsonb) ON CONFLICT(id) DO"
            + " UPDATE SET document=excluded.document",
        id,
        kind,
        Json.write(document));
  }

  public Map<String, Object> run(String id, String kind) {
    var list =
        jdbc.query(
            "SELECT document::text FROM operation_run WHERE id=? AND kind=?",
            (rs, n) -> Json.read(rs.getString(1)),
            id,
            kind);
    if (list.isEmpty()) throw ApiException.notFound();
    var doc = list.getFirst();
    if (doc.get("warehouseId") != null) authorize(doc.get("warehouseId").toString());
    return doc;
  }

  public void insertDataset(Map<String, Object> doc, Map<String, Object> semantic) {
    jdbc.update(
        "INSERT INTO dataset(id,warehouse_id,document,semantic_model) VALUES"
            + " (?,?,?::jsonb,?::jsonb)",
        doc.get("datasetId"),
        doc.get("warehouseId"),
        Json.write(doc),
        Json.write(semantic));
  }

  public void updateDataset(Map<String, Object> doc, Map<String, Object> semantic) {
    jdbc.update(
        "UPDATE dataset SET document=?::jsonb,semantic_model=?::jsonb,updated_at=now() WHERE id=?",
        Json.write(doc),
        Json.write(semantic),
        doc.get("datasetId"));
  }

  public void putQuery(Map<String, Object> doc) {
    jdbc.update(
        "INSERT INTO query_history(id,warehouse_id,dataset_id,document) VALUES (?,?,?,?::jsonb) ON"
            + " CONFLICT(id) DO UPDATE SET document=excluded.document",
        doc.get("queryId"),
        doc.get("warehouseId"),
        doc.get("datasetId"),
        Json.write(doc));
  }

  public Map<String, Object> settings() {
    return Json.read(
        jdbc.queryForObject(
            "SELECT document::text FROM platform_settings WHERE id=1", String.class));
  }

  public void settings(Map<String, Object> doc) {
    jdbc.update("UPDATE platform_settings SET document=?::jsonb WHERE id=1", Json.write(doc));
  }

  public List<Map<String, Object>> runs(String kind) {
    return jdbc.query(
        "SELECT document::text FROM operation_run WHERE kind=? ORDER BY created_at DESC",
        (rs, n) -> Json.read(rs.getString(1)),
        kind);
  }

  /** Evaluation lists never load the full result grids. */
  public List<Map<String, Object>> evaluationCases(String runId) {
    if (runId == null || runId.isBlank()) return List.of();
    run(runId, "EVALUATION");
    return jdbc.query(
        "SELECT (document - 'actualResult' - 'expectedResult')::text FROM operation_run"
            + " WHERE kind='EVALUATION_CASE' AND document->>'runId'=? ORDER BY created_at, id",
        (rs, row) -> Json.read(rs.getString(1)),
        runId);
  }

  /** Project immutable audit metadata only; event-specific payloads are never returned. */
  public List<Map<String, Object>> auditEvents(int limit) {
    return jdbc.query(
        "SELECT id, actor, action, resource_id, correlation_id, created_at FROM audit_event"
            + " ORDER BY created_at DESC, id DESC LIMIT ?",
        (row, index) ->
            Json.obj(
                "id", row.getString("id"),
                "actor", row.getString("actor"),
                "action", row.getString("action"),
                "resourceId", row.getString("resource_id"),
                "correlationId", row.getString("correlation_id"),
                "createdAt", row.getTimestamp("created_at").toInstant().toString()),
        limit);
  }

  /** Most recent run of one kind for a dataset (T-4.1.2 knowledge sync), or null. */
  public Map<String, Object> latestRun(String kind, String datasetId) {
    var list =
        jdbc.query(
            "SELECT document::text FROM operation_run WHERE kind=? AND document->>'datasetId'=?"
                + " ORDER BY created_at DESC LIMIT 1",
            (rs, n) -> Json.read(rs.getString(1)),
            kind,
            datasetId);
    return list.isEmpty() ? null : list.getFirst();
  }

  /** Approved knowledge examples of a dataset, oldest first (T-4.1.2). */
  public List<Map<String, Object>> knowledgeExamples(String datasetId) {
    return jdbc.query(
        "SELECT document::text FROM knowledge_example WHERE dataset_id=? ORDER BY created_at, id",
        (rs, n) -> Json.read(rs.getString(1)),
        datasetId);
  }

  public void insertKnowledgeExample(Map<String, Object> doc) {
    jdbc.update(
        "INSERT INTO knowledge_example(id,dataset_id,document) VALUES (?,?,?::jsonb)",
        doc.get("entryId"),
        doc.get("datasetId"),
        Json.write(doc));
  }

  public boolean deleteKnowledgeExample(String datasetId, String entryId) {
    return jdbc.update(
            "DELETE FROM knowledge_example WHERE dataset_id=? AND id=?", datasetId, entryId)
        > 0;
  }

  public void audit(String action, String id) {
    jdbc.update(
        "INSERT INTO audit_event(actor,action,resource_id,correlation_id) VALUES (?,?,?,?)",
        actor(),
        action,
        id,
        Errors.correlation());
  }

  public void audit(String action, String id, Map<String, Object> details) {
    jdbc.update(
        "INSERT INTO audit_event(actor,action,resource_id,correlation_id,details)"
            + " VALUES (?,?,?,?,?::jsonb)",
        actor(),
        action,
        id,
        Errors.correlation(),
        Json.write(details));
  }

  public List<String> accessibleWarehouseIds() {
    if (admin()) {
      return jdbc.queryForList("SELECT id FROM warehouse ORDER BY id", String.class);
    }
    return jdbc.queryForList(
        "SELECT warehouse_id FROM resource_access WHERE subject=? ORDER BY warehouse_id",
        String.class,
        actor());
  }

  public void grantWarehouseAccess(String warehouseId, String subject) {
    jdbc.update(
        "INSERT INTO resource_access(subject,warehouse_id) VALUES (?,?)"
            + " ON CONFLICT(subject,warehouse_id) DO NOTHING",
        subject,
        warehouseId);
  }

  private static void allowed(String table) {
    if (!Set.of("warehouse", "dataset", "query_history").contains(table))
      throw new IllegalArgumentException("Invalid metadata table");
  }
}
