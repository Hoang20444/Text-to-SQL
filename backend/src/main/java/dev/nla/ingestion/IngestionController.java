package dev.nla.ingestion;

import dev.nla.common.Page;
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
 * Ingestion source registry (T-5.2.1, US-5.2 AC1): ADMIN registers a source from a registered
 * dataset, previews its rows and checks the ingestion writer against the target tables. Running a
 * source through the four-step pipeline is the Sprint 6 pipeline task.
 */
@RestController
@RequestMapping("/api/v1/warehouse/ingestion")
public class IngestionController {
  private final IngestionSourceService sources;

  public IngestionController(IngestionSourceService sources) {
    this.sources = sources;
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
