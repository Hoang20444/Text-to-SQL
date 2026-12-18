package dev.nla.ingestion;

import dev.nla.common.Json;
import dev.nla.common.Page;
import dev.nla.store.Store;
import java.util.Map;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Ingestion source registry (T-5.2.1, US-5.2 AC1) and the four-step pipeline run (T-6.1.2): ADMIN
 * registers a source, previews it and checks the ingestion writer; a run copies the source through
 * RAW → STAGING → WAREHOUSE → MART in one target transaction.
 */
@RestController
@RequestMapping("/api/v1/warehouse/ingestion")
public class IngestionController {
  private final IngestionSourceService sources;
  private final PipelineService pipelines;
  private final Store store;

  public IngestionController(
      IngestionSourceService sources, PipelineService pipelines, Store store) {
    this.sources = sources;
    this.pipelines = pipelines;
    this.store = store;
  }

  @PostMapping("/run")
  @PreAuthorize("hasRole('ADMIN')")
  ResponseEntity<?> run(@RequestBody Map<String, Object> body) {
    return ResponseEntity.accepted().body(pipelines.run(body));
  }

  /** Runs on warehouses the caller may access, newest first. */
  @GetMapping("/runs")
  Object runs(@RequestParam Map<String, String> p) {
    return Page.of(
        store.runs("INGESTION").stream()
            .filter(
                run ->
                    store.canAccess(Json.str(run, "warehouseId"))
                        && store.canAccess(Json.str(run, "sourceWarehouseId")))
            .toList(),
        p,
        "startedAt",
        Set.of("createdAt", "startedAt", "completedAt", "durationMs", "rowsWritten", "status"));
  }

  @GetMapping("/runs/{id}")
  Object run(@PathVariable String id) {
    var run = store.run(id, "INGESTION");
    store.authorize(Json.str(run, "sourceWarehouseId"));
    return run;
  }

  @GetMapping("/sources")
  Object sources(@RequestParam Map<String, String> p) {
    return Page.of(sources.list(), p, "name", Set.of("name", "sourceId", "createdAt"));
  }

  @GetMapping("/sources/{sourceId}")
  Object source(@PathVariable String sourceId) {
    return sources.get(sourceId);
  }

  @PostMapping("/sources/preview")
  @PreAuthorize("hasRole('ADMIN')")
  Object preview(@RequestBody Map<String, Object> request) {
    return sources.preview(request);
  }

  @GetMapping("/sources/targets")
  @PreAuthorize("hasRole('ADMIN')")
  Object targets(@RequestParam Map<String, String> p) {
    return Page.of(
        sources.targets(p.getOrDefault("warehouseId", ""), p.getOrDefault("datasetId", "")),
        p,
        "name",
        Set.of("name", "schema"));
  }

  @PostMapping("/sources/validate")
  @PreAuthorize("hasRole('ADMIN')")
  Object validate(@RequestBody Map<String, Object> request) {
    return sources.validateDraft(request);
  }

  @PostMapping("/sources")
  @PreAuthorize("hasRole('ADMIN')")
  ResponseEntity<?> create(@RequestBody Map<String, Object> request) {
    return ResponseEntity.status(201).body(sources.create(request));
  }

  @PatchMapping("/sources/{sourceId}")
  @PreAuthorize("hasRole('ADMIN')")
  Object update(@PathVariable String sourceId, @RequestBody Map<String, Object> request) {
    return sources.update(sourceId, request);
  }

  @PostMapping("/sources/{sourceId}/test")
  @PreAuthorize("hasRole('ADMIN')")
  Object test(@PathVariable String sourceId) {
    return sources.test(sourceId);
  }
}
