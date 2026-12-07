package dev.nla.evaluation;

import dev.nla.common.ApiException;
import dev.nla.common.Json;
import java.util.*;

/**
 * T-8.1.2: compares two finished evaluation runs of the same suite so progress can be tracked
 * between models, prompts or semantic versions. Only stored run documents are read; nothing is
 * re-executed.
 */
final class EvaluationComparison {
  static final List<String> METRICS =
      List.of(
          "executionSuccessRate",
          "resultEquivalenceRate",
          "invalidSqlRejectionRate",
          "dialectAccuracy",
          "avgLatencyMs",
          "p95LatencyMs");
  private static final Set<String> LOWER_IS_BETTER = Set.of("avgLatencyMs", "p95LatencyMs");
  private static final Set<String> FINISHED = Set.of("SUCCESS", "PARTIAL", "FAILED");

  private EvaluationComparison() {}

  static Map<String, Object> compare(
      Map<String, Object> base,
      List<Map<String, Object>> baseCases,
      Map<String, Object> target,
      List<Map<String, Object>> targetCases) {
    if (Objects.equals(base.get("runId"), target.get("runId")))
      throw ApiException.bad("Cần chọn hai lần đánh giá khác nhau để so sánh.");
    for (var run : List.of(base, target))
      if (!FINISHED.contains(Json.str(run, "status")))
        throw ApiException.bad("Chỉ so sánh được lần đánh giá đã kết thúc.");
    if (!Objects.equals(base.get("suiteId"), target.get("suiteId")))
      throw ApiException.bad("Hai lần đánh giá phải dùng cùng một bộ câu hỏi.");

    var metrics = new LinkedHashMap<String, Object>();
    var baseMetrics = Json.map(base.get("metrics"));
    var targetMetrics = Json.map(target.get("metrics"));
    for (String metric : METRICS) {
      Object before = baseMetrics.get(metric);
      Object after = targetMetrics.get(metric);
      Double delta =
          before instanceof Number b && after instanceof Number a
              ? a.doubleValue() - b.doubleValue()
              : null;
      metrics.put(
          metric,
          Json.obj("base", before, "target", after, "delta", delta, "trend", trend(metric, delta)));
    }

    var before = byCase(baseCases);
    var after = byCase(targetCases);
    var caseIds = new LinkedHashSet<String>(before.keySet());
    caseIds.addAll(after.keySet());
    var counts = new LinkedHashMap<String, Object>();
    for (String change : List.of("IMPROVED", "REGRESSED", "UNCHANGED", "ADDED", "REMOVED"))
      counts.put(change, 0);
    var cases = new ArrayList<Map<String, Object>>();
    for (String caseId : caseIds) {
      var b = before.get(caseId);
      var a = after.get(caseId);
      String change = change(b, a);
      counts.merge(change, 1, (x, y) -> (Integer) x + (Integer) y);
      var any = a != null ? a : b;
      cases.add(
          Json.obj(
              "caseId",
              caseId,
              "question",
              any.get("question"),
              "difficulty",
              any.get("difficulty"),
              "baseStatus",
              b == null ? null : b.get("status"),
              "targetStatus",
              a == null ? null : a.get("status"),
              "baseResultId",
              b == null ? null : b.get("resultId"),
              "targetResultId",
              a == null ? null : a.get("resultId"),
              "change",
              change));
    }

    return Json.obj(
        "base",
        summary(base),
        "target",
        summary(target),
        "sameContext",
        Json.obj(
            "warehouse",
            Objects.equals(base.get("warehouseId"), target.get("warehouseId")),
            "dataset",
            Objects.equals(base.get("datasetId"), target.get("datasetId")),
            "suiteVersion",
            Objects.equals(base.get("suiteVersion"), target.get("suiteVersion")),
            "semanticVersion",
            Objects.equals(base.get("semanticVersion"), target.get("semanticVersion")),
            "model",
            Objects.equals(base.get("model"), target.get("model"))),
        "metrics",
        metrics,
        "changes",
        counts,
        "cases",
        cases);
  }

  private static String trend(String metric, Double delta) {
    if (delta == null) return null;
    if (Math.abs(delta) < 1e-9) return "UNCHANGED";
    boolean better = LOWER_IS_BETTER.contains(metric) ? delta < 0 : delta > 0;
    return better ? "IMPROVED" : "REGRESSED";
  }

  private static String change(Map<String, Object> before, Map<String, Object> after) {
    if (before == null) return "ADDED";
    if (after == null) return "REMOVED";
    boolean passedBefore = "PASSED".equals(before.get("status"));
    boolean passedAfter = "PASSED".equals(after.get("status"));
    if (passedBefore == passedAfter) return "UNCHANGED";
    return passedAfter ? "IMPROVED" : "REGRESSED";
  }

  private static Map<String, Map<String, Object>> byCase(List<Map<String, Object>> cases) {
    var out = new LinkedHashMap<String, Map<String, Object>>();
    for (var item : cases) out.putIfAbsent(Json.str(item, "caseId"), item);
    return out;
  }

  private static Map<String, Object> summary(Map<String, Object> run) {
    var out = new LinkedHashMap<String, Object>();
    for (String key :
        List.of(
            "runId",
            "status",
            "warehouseId",
            "datasetId",
            "engine",
            "model",
            "mode",
            "suiteId",
            "suiteVersion",
            "semanticVersion",
            "createdAt",
            "completedAt")) out.put(key, run.get(key));
    return out;
  }
}
