package dev.nla.registry;

import dev.nla.common.ApiException;
import dev.nla.common.Errors;
import dev.nla.common.Json;
import dev.nla.common.Page;
import dev.nla.common.Requests;
import dev.nla.store.Store;
import dev.nla.warehouse.Adapters;
import dev.nla.warehouse.ConnectionDiagnosis;
import java.time.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/**
 * Warehouse registry: list/read (T-1.1.1), register, update, connection test, discovery (T-2.1.1).
 */
@RestController
@RequestMapping("/api/v1")
public class WarehouseController {
  private final Store store;
  private final Adapters adapters;
  private final CatalogService catalog;

  public WarehouseController(Store store, Adapters adapters, CatalogService catalog) {
    this.store = store;
    this.adapters = adapters;
    this.catalog = catalog;
  }

  static final Set<String> WRITER_FIELDS =
      Set.of(
          "importUsername",
          "importCredentialReference",
          "ingestionUsername",
          "ingestionCredentialReference");

  /** Connection fields and writer usernames are for ADMIN only; references never leave Java. */
  Map<String, Object> safe(Map<String, Object> w) {
    var out = new LinkedHashMap<>(w);
    out.remove("importCredentialReference");
    out.remove("ingestionCredentialReference");
    if (!store.admin()) {
      for (String k :
          List.of(
              "host",
              "port",
              "database",
              "defaultSchema",
              "username",
              "importUsername",
              "ingestionUsername")) out.remove(k);
    } else {
      String id = Json.str(w, "warehouseId");
      out.put("importUsername", store.importUsername(id));
      out.put("ingestionUsername", store.ingestionUsername(id));
    }
    return out;
  }

  /**
   * A writer is optional, but when given it needs both a username and an env:NAME reference that
   * resolves on this server (T-5.2.1, US-5.2 AC2).
   */
  private void validateWriter(String kind, String username, String reference) {
    boolean noUser = username == null || username.isBlank();
    boolean noReference = reference == null || reference.isBlank();
    if (noUser && noReference) return;
    if (noUser || noReference || !username.matches("[A-Za-z0-9_.@-]{1,255}"))
      throw ApiException.bad(
          "Cần khai báo cả " + kind + "Username và " + kind + "CredentialReference hợp lệ.");
    adapters.password(reference);
  }

  /** Saves the writer principals present in the body, keeping the stored ones otherwise. */
  private void saveWriters(String id, Map<String, Object> b) {
    if (b.containsKey("importUsername") || b.containsKey("importCredentialReference")) {
      String user =
          b.containsKey("importUsername")
              ? blankToNull(b, "importUsername")
              : store.importUsername(id);
      String reference =
          b.containsKey("importCredentialReference")
              ? blankToNull(b, "importCredentialReference")
              : store.importCredential(id);
      validateWriter("import", user, reference);
      store.updateImportWriter(id, user, reference);
    }
    if (b.containsKey("ingestionUsername") || b.containsKey("ingestionCredentialReference")) {
      String user =
          b.containsKey("ingestionUsername")
              ? blankToNull(b, "ingestionUsername")
              : store.ingestionUsername(id);
      String reference =
          b.containsKey("ingestionCredentialReference")
              ? blankToNull(b, "ingestionCredentialReference")
              : store.ingestionCredential(id);
      validateWriter("ingestion", user, reference);
      store.updateIngestionWriter(id, user, reference);
    }
  }

  private static String blankToNull(Map<String, Object> b, String key) {
    String value = Json.str(b, key);
    return value.isBlank() ? null : value;
  }

  @GetMapping("/warehouses")
  Object warehouses(@RequestParam Map<String, String> p) {
    return Page.of(
        store.warehouses().stream().map(this::safe).toList(),
        p,
        "name",
        Set.of("name", "engine", "status", "createdAt", "updatedAt"));
  }

  @GetMapping("/warehouses/{id}")
  Object warehouse(@PathVariable String id) {
    return safe(store.warehouse(id));
  }

  @PostMapping("/warehouses")
  @PreAuthorize("hasRole('ADMIN')")
  ResponseEntity<?> create(@RequestBody Map<String, Object> b) {
    var allowed =
        new HashSet<>(
            Set.of(
                "name",
                "engine",
                "host",
                "port",
                "database",
                "defaultSchema",
                "username",
                "credentialReference"));
    allowed.addAll(WRITER_FIELDS);
    Requests.fields(b, allowed);
    Requests.required(b, "name", "engine", "host", "database", "username", "credentialReference");
    var connection = new LinkedHashMap<>(b);
    WRITER_FIELDS.forEach(connection::remove);
    adapters.validate(connection);
    adapters.password(Json.str(b, "credentialReference"));
    validateWriter(
        "import", blankToNull(b, "importUsername"), blankToNull(b, "importCredentialReference"));
    validateWriter(
        "ingestion",
        blankToNull(b, "ingestionUsername"),
        blankToNull(b, "ingestionCredentialReference"));
    String id = Json.id("wh");
    var doc = new LinkedHashMap<>(connection);
    doc.remove("credentialReference");
    doc.putAll(
        Json.obj(
            "warehouseId",
            id,
            "status",
            "INVALID",
            "capabilities",
            adapters.get(doc).getCapabilities(),
            "createdAt",
            Instant.now().toString(),
            "updatedAt",
            Instant.now().toString()));
    store.insertWarehouse(doc, Json.str(b, "credentialReference"));
    saveWriters(id, b);
    store.audit("WAREHOUSE_REGISTER", id);
    return ResponseEntity.created(java.net.URI.create("/api/v1/warehouses/" + id)).body(safe(doc));
  }

  @PatchMapping("/warehouses/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  Object update(@PathVariable String id, @RequestBody Map<String, Object> b) {
    var allowed =
        new HashSet<>(
            Set.of(
                "name",
                "host",
                "port",
                "database",
                "defaultSchema",
                "username",
                "credentialReference",
                "status"));
    allowed.addAll(WRITER_FIELDS);
    Requests.fields(b, allowed);
    var w = store.warehouse(id);
    var changed = new LinkedHashMap<>(w);
    changed.putAll(b);
    changed.remove("credentialReference");
    WRITER_FIELDS.forEach(changed::remove);
    adapters.validate(changed);
    String reference =
        b.containsKey("credentialReference")
            ? Json.str(b, "credentialReference")
            : store.credential(id);
    adapters.password(reference);
    if (b.containsKey("status") && !Set.of("ACTIVE", "DISABLED").contains(Json.str(b, "status")))
      throw ApiException.bad("Status không hợp lệ.");
    if ("ACTIVE".equals(b.get("status"))) {
      try {
        if (!adapters.get(changed).testConnection(changed, adapters.password(reference)))
          throw new Exception();
      } catch (Exception e) {
        throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "WAREHOUSE_CONNECTION_ERROR",
            "Không thể kích hoạt warehouse chưa kết nối được.");
      }
    }
    changed.put("updatedAt", Instant.now().toString());
    saveWriters(id, b);
    store.updateWarehouse(changed, reference);
    store.audit("WAREHOUSE_UPDATE", id);
    return safe(changed);
  }

  @PostMapping("/warehouses/{id}/test")
  @PreAuthorize("hasRole('ADMIN')")
  Object test(@PathVariable String id) {
    var w = store.warehouse(id);
    long start = System.nanoTime();
    boolean reachable = false;
    String reason = null;
    try {
      reachable = adapters.get(w).testConnection(w, adapters.password(store.credential(id)));
      if (!reachable) reason = "CONNECTION_FAILED";
    } catch (java.sql.SQLException e) {
      // Only a reason code is returned; driver messages and secrets stay server-side.
      reason = ConnectionDiagnosis.reason(e);
    } catch (ApiException e) {
      reason = e.status == HttpStatus.FORBIDDEN ? "HOST_NOT_ALLOWED" : "CREDENTIAL_NOT_CONFIGURED";
    }
    if (!Json.str(w, "status").equals("DISABLED")) {
      w.put("status", reachable ? "ACTIVE" : "UNAVAILABLE");
      store.updateWarehouse(w, null);
    }
    store.audit("WAREHOUSE_TEST", id);
    return Json.obj(
        "warehouseId",
        id,
        "reachable",
        reachable,
        "latencyMs",
        (System.nanoTime() - start) / 1000000,
        "checkedAt",
        Instant.now().toString(),
        "error",
        reachable
            ? null
            : Errors.body(
                "WAREHOUSE_CONNECTION_ERROR",
                ConnectionDiagnosis.message(reason),
                Json.obj("reason", reason)));
  }

  @PostMapping("/warehouses/{id}/discover")
  @PreAuthorize("hasRole('ADMIN')")
  ResponseEntity<?> discover(@PathVariable String id) {
    store.warehouse(id);
    String runId = Json.id("discover");
    var run =
        Json.obj(
            "runId",
            runId,
            "warehouseId",
            id,
            "status",
            "RUNNING",
            "createdAt",
            Instant.now().toString(),
            "completedAt",
            null,
            "metadata",
            null,
            "error",
            null);
    store.run(runId, "DISCOVERY", run);
    try {
      var tables = catalog.discover(id, true);
      String schemaVersion = CatalogService.schemaVersion(tables);
      run.put("schemaVersion", schemaVersion);
      run.put("tableCount", tables.size());
      // A successful discovery proves the connection and records the structure version.
      var w = store.warehouse(id);
      w.put("schemaVersion", schemaVersion);
      w.put("lastDiscoveredAt", Instant.now().toString());
      if (!Json.str(w, "status").equals("DISABLED")) w.put("status", "ACTIVE");
      w.put("updatedAt", Instant.now().toString());
      store.updateWarehouse(w, null);
      var schemas = new TreeMap<String, List<Map<String, Object>>>();
      for (var table : tables)
        schemas.computeIfAbsent(Json.str(table, "schema"), k -> new ArrayList<>()).add(table);
      run.put(
          "metadata",
          Json.obj(
              "schemas",
              schemas.entrySet().stream()
                  .map(e -> Json.obj("name", e.getKey(), "tables", e.getValue()))
                  .toList()));
      run.put("status", "SUCCESS");
    } catch (ApiException e) {
      run.put("status", "FAILED");
      run.put("error", Errors.body(e.code, e.getMessage(), e.details));
    }
    run.put("completedAt", Instant.now().toString());
    store.run(runId, "DISCOVERY", run);
    store.audit("METADATA_DISCOVER", id);
    return ResponseEntity.accepted().body(run);
  }

  @GetMapping("/warehouses/{id}/discoveries/{runId}")
  Object discovery(@PathVariable String id, @PathVariable String runId) {
    store.warehouse(id);
    var run = store.run(runId, "DISCOVERY");
    if (!id.equals(run.get("warehouseId"))) throw ApiException.notFound();
    return run;
  }
}
