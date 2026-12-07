package dev.nla.evaluation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.nla.common.ApiException;
import dev.nla.common.Json;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** T-8.1.2: comparing two stored evaluation runs of the same suite. */
class EvaluationComparisonTest {
  private static Map<String, Object> run(String id, String status, double equivalence, long p95) {
    return Json.obj(
        "runId",
        id,
        "status",
        status,
        "suiteId",
        "chinook-core",
        "suiteVersion",
        "1",
        "warehouseId",
        "wh-pg",
        "datasetId",
        "ds-pg",
        "model",
        "model-" + id,
        "metrics",
        Json.obj(
            "resultEquivalenceRate", equivalence, "p95LatencyMs", p95, "dialectAccuracy", null));
  }

  private static Map<String, Object> result(String caseId, String status) {
    return Json.obj("caseId", caseId, "resultId", caseId + "-r", "status", status);
  }

  @Test
  void reportsMetricTrendsAndPerCaseChanges() {
    var out =
        EvaluationComparison.compare(
            run("a", "SUCCESS", 0.5, 900),
            List.of(result("c1", "FAILED"), result("c2", "PASSED"), result("c3", "PASSED")),
            run("b", "PARTIAL", 0.75, 1200),
            List.of(result("c1", "PASSED"), result("c2", "ERROR"), result("c4", "PASSED")));

    var metrics = Json.map(out.get("metrics"));
    assertThat(Json.map(metrics.get("resultEquivalenceRate")))
        .containsEntry("delta", 0.25)
        .containsEntry("trend", "IMPROVED");
    assertThat(Json.map(metrics.get("p95LatencyMs"))).containsEntry("trend", "REGRESSED");
    assertThat(Json.map(metrics.get("dialectAccuracy")))
        .containsEntry("delta", null)
        .containsEntry("trend", null);

    assertThat(Json.map(out.get("changes")))
        .containsEntry("IMPROVED", 1)
        .containsEntry("REGRESSED", 1)
        .containsEntry("REMOVED", 1)
        .containsEntry("ADDED", 1)
        .containsEntry("UNCHANGED", 0);
    assertThat(Json.objects(out.get("cases")))
        .extracting(c -> c.get("caseId") + ":" + c.get("change"))
        .containsExactly("c1:IMPROVED", "c2:REGRESSED", "c3:REMOVED", "c4:ADDED");
    assertThat(Json.map(out.get("sameContext")))
        .containsEntry("dataset", true)
        .containsEntry("model", false);
  }

  @Test
  void rejectsRunsThatCannotBeCompared() {
    var done = run("a", "SUCCESS", 1, 1);
    assertThatThrownBy(() -> EvaluationComparison.compare(done, List.of(), done, List.of()))
        .isInstanceOf(ApiException.class);
    assertThatThrownBy(
            () ->
                EvaluationComparison.compare(done, List.of(), run("b", "RUNNING", 1, 1), List.of()))
        .isInstanceOf(ApiException.class);
    var otherSuite = run("b", "SUCCESS", 1, 1);
    otherSuite.put("suiteId", "dataset-schema");
    assertThatThrownBy(() -> EvaluationComparison.compare(done, List.of(), otherSuite, List.of()))
        .isInstanceOf(ApiException.class)
        .satisfies(e -> assertThat(((ApiException) e).code).isEqualTo("INVALID_REQUEST"));
  }
}
