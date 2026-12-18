package dev.nla.query;

import static org.assertj.core.api.Assertions.assertThat;

import dev.nla.common.Json;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** T-4.3.2, US-4.3 AC2: the AI chart suggestion is checked against the real result. */
class ChartSpecsTest {
  private static Map<String, Object> col(String name, String type) {
    return Json.obj("name", name, "label", name, "dataType", type, "semanticRole", "OTHER");
  }

  /** country (STRING) and revenue (DECIMAL as string) over three rows. */
  private static Map<String, Object> byCountry() {
    return Json.obj(
        "columns",
        List.of(col("country", "STRING"), col("revenue", "DECIMAL"), col("orders", "INTEGER")),
        "rows",
        List.of(
            Json.obj("country", "VN", "revenue", "120.50", "orders", 3),
            Json.obj("country", "US", "revenue", "80.00", "orders", 2),
            Json.obj("country", "FR", "revenue", null, "orders", 1)));
  }

  private static Map<String, Object> rec(String type, String x, String... series) {
    return Json.obj(
        "type",
        type,
        "title",
        "Doanh thu",
        "x",
        x,
        "series",
        Arrays.stream(series).map(s -> Json.obj("column", s, "label", "Nhãn " + s)).toList());
  }

  @Test
  void keepsAValidBarChartBuiltOnlyFromAllowedFields() {
    var spec = rec("bar", "country", "revenue");
    spec.put("onClick", "alert(1)");
    var chart = ChartSpecs.decide(spec, byCountry());
    assertThat(chart)
        .containsExactly(
            Map.entry("type", "bar"),
            Map.entry("title", "Doanh thu"),
            Map.entry("x", "country"),
            Map.entry("series", List.of(Json.obj("column", "revenue", "label", "Nhãn revenue"))));
  }

  @Test
  void matchesAliasesCaseInsensitivelyAndReturnsTheRealColumnName() {
    var chart = ChartSpecs.decide(rec("line", "COUNTRY", "Revenue"), byCountry());
    assertThat(chart.get("type")).isEqualTo("line");
    assertThat(chart.get("x")).isEqualTo("country");
    assertThat(Json.objects(chart.get("series")).get(0).get("column")).isEqualTo("revenue");
  }

  @Test
  void fallsBackToTableWhenAColumnIsMissing() {
    var chart = ChartSpecs.decide(rec("bar", "region", "revenue"), byCountry());
    assertThat(chart.get("type")).isEqualTo("table");
    assertThat(chart.get("series")).isEqualTo(List.of());
    assertThat(chart).doesNotContainKey("x");
    assertThat((String) chart.get("reason")).contains("region");

    chart = ChartSpecs.decide(rec("bar", "country", "profit"), byCountry());
    assertThat(chart.get("type")).isEqualTo("table");
    assertThat((String) chart.get("reason")).contains("profit");
  }

  @Test
  void fallsBackToTableWhenTheSeriesIsNotNumeric() {
    var chart = ChartSpecs.decide(rec("bar", "revenue", "country"), byCountry());
    assertThat(chart.get("type")).isEqualTo("table");
    assertThat((String) chart.get("reason")).contains("country").contains("STRING");
  }

  @Test
  void rejectsShapesThatDoNotFitTheType() {
    assertThat(ChartSpecs.decide(rec("bar", "country", "revenue", "orders"), byCountry()))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("grouped-bar", "country", "revenue"), byCountry()))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("grouped-bar", "country", "revenue", "orders"), byCountry()))
        .containsEntry("type", "grouped-bar");
    assertThat(ChartSpecs.decide(rec("line", null, "revenue"), byCountry()))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("bar", "country", "revenue", "revenue"), byCountry()))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("number", null, "orders"), byCountry()))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("bar", "country"), byCountry()))
        .containsEntry("type", "table");
  }

  @Test
  void preservesMultiAxisRecommendationsAndGroupedTimeline() {
    var result =
        Json.obj(
            "columns",
            List.of(
                col("day", "DATE"),
                col("channel", "STRING"),
                Json.obj("name", "value", "dataType", "DECIMAL", "unit", "USD"),
                Json.obj("name", "orders", "dataType", "INTEGER", "unit", "count")),
            "rows",
            List.of(
                Json.obj("day", "2025-01-01", "channel", "Store", "value", "12.00", "orders", 2)));
    for (var kind : List.of("line", "column", "grouped-bar")) {
      assertThat(ChartSpecs.decide(rec(kind, "day", "value", "orders"), result))
          .containsEntry("type", kind);
    }
    assertThat(ChartSpecs.decide(rec("stacked-bar", "day", "value", "orders"), result))
        .containsEntry("type", "table");
    var longSeries = rec("line", "day", "value");
    longSeries.put("group", "channel");
    assertThat(ChartSpecs.decide(longSeries, result))
        .containsEntry("type", "line")
        .containsEntry("group", "channel");
  }

  @Test
  void rejectsUnknownTypesAndMissingRecommendations() {
    var chart = ChartSpecs.decide(rec("scatter", "country", "revenue"), byCountry());
    assertThat(chart.get("type")).isEqualTo("table");
    assertThat((String) chart.get("reason")).contains("scatter");

    chart = ChartSpecs.decide(null, byCountry());
    assertThat(chart.get("type")).isEqualTo("table");
    assertThat(chart.get("title")).isEqualTo(ChartSpecs.DEFAULT_TITLE);
    assertThat(chart).containsKey("reason");

    chart = ChartSpecs.decide(rec("table", null), byCountry());
    assertThat(chart).containsEntry("type", "table").doesNotContainKey("reason");
  }

  @Test
  void pieNeedsNonNegativeValuesWithAPositiveTotal() {
    assertThat(ChartSpecs.decide(rec("pie", "country", "revenue"), byCountry()))
        .containsEntry("type", "pie");
    var negative =
        Json.obj(
            "columns",
            List.of(col("country", "STRING"), col("profit", "FLOAT")),
            "rows",
            List.of(
                Json.obj("country", "VN", "profit", 5.0),
                Json.obj("country", "US", "profit", -1.5)));
    assertThat(ChartSpecs.decide(rec("pie", "country", "profit"), negative))
        .containsEntry("type", "table");
    var zero =
        Json.obj(
            "columns",
            List.of(col("country", "STRING"), col("profit", "BIGINT")),
            "rows",
            List.of(Json.obj("country", "VN", "profit", "0")));
    assertThat(ChartSpecs.decide(rec("pie", "country", "profit"), zero))
        .containsEntry("type", "table");
  }

  @Test
  void aSingleNumberBecomesAKpiCardWhateverWasSuggested() {
    var scalar =
        Json.obj(
            "columns", List.of(col("total", "BIGINT")), "rows", List.of(Json.obj("total", "412")));
    var chart = ChartSpecs.decide(rec("bar", "country", "revenue"), scalar);
    assertThat(chart.get("type")).isEqualTo("number");
    assertThat(chart).doesNotContainKey("x");
    assertThat(chart.get("series"))
        .isEqualTo(List.of(Json.obj("column", "total", "label", "total")));
    assertThat(ChartSpecs.decide(null, scalar)).containsEntry("type", "number");
  }

  @Test
  void emptyOrAllNullResultsAreShownAsTable() {
    var empty = Json.obj("columns", byCountry().get("columns"), "rows", List.of());
    assertThat((String) ChartSpecs.decide(rec("bar", "country", "revenue"), empty).get("reason"))
        .contains("Không có dòng");
    var nulls =
        Json.obj(
            "columns",
            List.of(col("country", "STRING"), col("revenue", "DECIMAL")),
            "rows",
            List.of(Json.obj("country", "VN", "revenue", null)));
    assertThat(ChartSpecs.decide(rec("bar", "country", "revenue"), nulls))
        .containsEntry("type", "table");
  }

  @Test
  void suggestsChartsForStructuredSemanticSelections() {
    var bar = ChartSpecs.suggest(List.of("revenue"), List.of("country"), byCountry());
    assertThat(ChartSpecs.decide(bar, byCountry())).containsEntry("type", "bar");
    var grouped = ChartSpecs.suggest(List.of("revenue", "orders"), List.of("country"), byCountry());
    assertThat(ChartSpecs.decide(grouped, byCountry())).containsEntry("type", "grouped-bar");
    var many = ChartSpecs.suggest(List.of("revenue"), List.of("country", "city"), byCountry());
    assertThat(ChartSpecs.decide(many, byCountry()))
        .containsEntry("type", "table")
        .containsKey("reason");

    var byMonth =
        Json.obj(
            "columns",
            List.of(
                Json.obj(
                    "name", "month", "label", "month", "dataType", "DATE", "semanticRole", "TIME"),
                col("revenue", "DECIMAL")),
            "rows",
            List.of(
                Json.obj("month", "2026-01-01", "revenue", "10.00"),
                Json.obj("month", "2026-02-01", "revenue", "12.00")));
    var line = ChartSpecs.suggest(List.of("revenue"), List.of("month"), byMonth);
    assertThat(ChartSpecs.decide(line, byMonth))
        .containsEntry("type", "line")
        .containsEntry("x", "month");
  }

  @Test
  void replacesOverlongOrBlankTitlesAndLabels() {
    var spec = rec("bar", "country", "revenue");
    spec.put("title", "x".repeat(ChartSpecs.MAX_TITLE + 1));
    spec.put("series", List.of(Json.obj("column", "revenue", "label", " ")));
    var chart = ChartSpecs.decide(spec, byCountry());
    assertThat(chart.get("title")).isEqualTo(ChartSpecs.DEFAULT_TITLE);
    assertThat(Json.objects(chart.get("series")).get(0).get("label")).isEqualTo("revenue");
  }

  @ParameterizedTest
  @ValueSource(strings = {"column", "donut", "pareto", "treemap", "box"})
  void acceptsAdditionalViewsOfARealCategoryMeasure(String type) {
    assertThat(ChartSpecs.decide(rec(type, "country", "revenue"), byCountry()))
        .containsEntry("type", type)
        .containsEntry("x", "country");
  }

  @ParameterizedTest
  @ValueSource(strings = {"heatmap", "bump"})
  void checksRequiredGroupsAgainstActualResultAliases(String type) {
    var output = extendedResult();
    var spec = rec(type, "day", "revenue");
    spec.put("group", "COUNTRY");
    assertThat(ChartSpecs.decide(spec, output))
        .containsEntry("type", type)
        .containsEntry("group", "country");
    spec.put("group", "revenue");
    assertThat(ChartSpecs.decide(spec, output)).containsEntry("type", "table");
  }

  @ParameterizedTest
  @ValueSource(strings = {"waterfall", "funnel"})
  void orderedStagesRequireAnExplicitSeparateNumericColumn(String type) {
    var output = extendedResult();
    var spec = rec(type, "country", "revenue");
    assertThat(ChartSpecs.decide(spec, output)).containsEntry("type", "table");
    spec.put("order", "DAY");
    assertThat(ChartSpecs.decide(spec, output)).containsEntry("type", "table");
    spec.put("order", "ORDERS");
    assertThat(ChartSpecs.decide(spec, output))
        .containsEntry("type", type)
        .containsEntry("order", "orders");
  }

  @ParameterizedTest
  @ValueSource(strings = {"anomaly", "calendar"})
  void recognizesTypedTimelineOutputs(String type) {
    assertThat(ChartSpecs.decide(rec(type, "day", "revenue"), extendedResult()))
        .containsEntry("type", type);
    assertThat(ChartSpecs.decide(rec(type, "country", "revenue"), extendedResult()))
        .containsEntry("type", "table");
  }

  @Test
  void validatesNumericCoordinatesAndRequiredSeries() {
    var output = extendedResult();
    assertThat(ChartSpecs.decide(rec("scatter", "orders", "revenue"), output))
        .containsEntry("type", "scatter");
    assertThat(ChartSpecs.decide(rec("scatter", "country", "revenue"), output))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("bubble", "orders", "revenue"), output))
        .containsEntry("type", "table");
    assertThat(ChartSpecs.decide(rec("bubble", "orders", "revenue", "weight"), output))
        .containsEntry("type", "bubble");
    assertThat(ChartSpecs.decide(rec("combo", "day", "orders", "revenue"), output))
        .containsEntry("type", "combo");
    assertThat(ChartSpecs.decide(rec("candlestick", "day", "orders", "revenue", "weight"), output))
        .containsEntry("type", "table");
    assertThat(
            ChartSpecs.decide(
                rec("candlestick", "day", "revenue", "high", "low", "weight"), output))
        .containsEntry("type", "candlestick");
    assertThat(ChartSpecs.decide(rec("stacked-bar", "day", "revenue", "weight"), output))
        .containsEntry("type", "stacked-bar");
  }

  @Test
  void validatesHistogramBinsAndRejectsMixedKnownUnitsOnOneAxis() {
    var spec = rec("histogram", null, "revenue");
    spec.put("bins", 12);
    assertThat(ChartSpecs.decide(spec, byCountry()))
        .containsEntry("type", "histogram")
        .containsEntry("bins", 12);
    spec.put("bins", 41);
    assertThat(ChartSpecs.decide(spec, byCountry()))
        .containsEntry("type", "histogram")
        .doesNotContainKey("bins");

    var result = byCountry();
    Json.objects(result.get("columns")).get(1).put("unit", "BRL");
    Json.objects(result.get("columns")).get(2).put("unit", "đơn");
    assertThat(ChartSpecs.decide(rec("stacked-bar", "country", "revenue", "orders"), result))
        .containsEntry("type", "table");
  }

  @Test
  void avoidsAnEmptyKpiOrMalformedNumericHint() {
    var scalar =
        Json.obj(
            "columns", List.of(col("value", "FLOAT")), "rows", List.of(Json.obj("value", null)));
    assertThat(ChartSpecs.decide(rec("number", null, "value"), scalar))
        .containsEntry("type", "table");
  }

  private static Map<String, Object> extendedResult() {
    return Json.obj(
        "columns",
        List.of(
            col("country", "STRING"),
            col("day", "DATE"),
            col("revenue", "DECIMAL"),
            col("orders", "INTEGER"),
            col("weight", "DECIMAL"),
            col("high", "DECIMAL"),
            col("low", "DECIMAL")),
        "rows",
        List.of(
            Json.obj(
                "country",
                "VN",
                "day",
                "2026-01-01",
                "revenue",
                "5",
                "orders",
                1,
                "weight",
                "6",
                "high",
                "7",
                "low",
                "4"),
            Json.obj(
                "country",
                "CA",
                "day",
                "2026-01-02",
                "revenue",
                "6",
                "orders",
                2,
                "weight",
                "5",
                "high",
                "7",
                "low",
                "4")));
  }
}
