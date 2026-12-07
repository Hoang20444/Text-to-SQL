package dev.nla.query;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/datasets/{datasetId}/reports/monthly")
public class MonthlyReportController {
  private final MonthlyReportService reports;

  public MonthlyReportController(MonthlyReportService reports) {
    this.reports = reports;
  }

  @PostMapping
  @PreAuthorize("hasAnyRole('ANALYST','ADMIN')")
  ResponseEntity<?> run(@PathVariable String datasetId, @RequestBody Map<String, Object> body) {
    return ResponseEntity.status(201).body(reports.run(datasetId, body));
  }

  @GetMapping("/{reportId}")
  Object get(@PathVariable String datasetId, @PathVariable String reportId) {
    return reports.get(datasetId, reportId);
  }
}
