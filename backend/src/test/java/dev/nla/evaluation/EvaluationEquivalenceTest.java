package dev.nla.evaluation;

import static org.assertj.core.api.Assertions.assertThat;

import dev.nla.common.Json;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** T-7.1.2: result tables are compared by value, honouring ORDER BY only when the oracle has it. */
class EvaluationEquivalenceTest {
  private static Map<String, Object> result(boolean truncated, Object... rows) {
    return Json.obj(
        "columns",
        List.of(
            Json.obj("name", "country", "dataType", "STRING"),
            Json.obj("name", "revenue", "dataType", "DECIMAL")),
        "rows",
        List.of(rows),
        "truncated",
        truncated);
  }

  private static Map<String, Object> row(String country, String revenue) {
    return Json.obj("country", country, "revenue", revenue);
  }

  @Test
  void ignoresRowOrderWithoutOrderByAndTrailingZeros() {
    var expected = result(false, row("VN", "300.00"), row("US", "50.25"));
    var actual = result(false, row("US", "50.250"), row("VN", "300"));
    assertThat(EvaluationService.equivalent(expected, actual, "SELECT country, SUM(x) GROUP BY 1"))
        .isTrue();
  }

  @Test
  void respectsOrderWhenTheOracleOrders() {
    var expected = result(false, row("VN", "300.00"), row("US", "50.25"));
    var actual = result(false, row("US", "50.25"), row("VN", "300.00"));
    assertThat(EvaluationService.equivalent(expected, actual, "SELECT ... ORDER BY revenue DESC"))
        .isFalse();
  }

  @Test
  void differentValuesColumnsOrTruncationAreNotEquivalent() {
    var expected = result(false, row("VN", "300.00"));
    assertThat(EvaluationService.equivalent(expected, result(false, row("VN", "299.99")), "SELECT"))
        .isFalse();
    assertThat(EvaluationService.equivalent(expected, result(true, row("VN", "300.00")), "SELECT"))
        .isFalse();
    var otherColumns =
        Json.obj(
            "columns",
            List.of(Json.obj("name", "nation", "dataType", "STRING")),
            "rows",
            List.of(Json.obj("nation", "VN")),
            "truncated",
            false);
    assertThat(EvaluationService.equivalent(expected, otherColumns, "SELECT")).isFalse();
  }
}
