package dev.nla.query;

import dev.nla.common.Json;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Decides the final chart of a query from the AI recommendation and the real result (T-4.3.2,
 * US-4.3 AC2).
 *
 * <p>The recommendation is only a suggestion: Python knows the SQL aliases but not the data types
 * the warehouse actually returned. Here every referenced column must exist in the result, every
 * series must be numeric and the shape must fit the chart type (domain.md, ChartSpec). Anything
 * that does not fit becomes a {@code table} with a Vietnamese {@code reason}, so the UI never draws
 * a broken chart. The output is rebuilt from allowlisted fields only.
 */
final class ChartSpecs {
  static final Set<String> TYPES =
      Set.of(
          "table",
          "number",
          "bar",
          "column",
          "grouped-bar",
          "stacked-bar",
          "line",
          "area",
          "pie",
          "donut",
          "scatter",
          "histogram",
          "heatmap",
          "bubble",
          "combo",
          "treemap",
          "waterfall",
          "pareto",
          "box",
          "funnel",
          "bump",
          "candlestick",
          "anomaly",
          "calendar");
  static final Set<String> NUMERIC = Set.of("INTEGER", "BIGINT", "DECIMAL", "FLOAT");
  private static final Set<String> TIME_TYPES = Set.of("DATE", "TIMESTAMP");
  private static final Set<String> NUMERIC_X = Set.of("scatter", "bubble");
  private static final Set<String> TIME_X = Set.of("bump", "candlestick", "anomaly", "calendar");
  private static final Set<String> OPTIONAL_X = Set.of("number", "histogram", "box");
  private static final Set<String> REQUIRED_GROUP = Set.of("heatmap", "bump");
  private static final Set<String> OPTIONAL_GROUP =
      Set.of("treemap", "grouped-bar", "stacked-bar", "line", "area");
  private static final Set<String> REQUIRED_ORDER = Set.of("waterfall", "funnel");
  private static final Set<String> SHARED_AXIS = Set.of("stacked-bar", "area", "candlestick");
  private static final Set<String> MULTI_AXIS = Set.of("line", "column", "grouped-bar");
  private static final int MAX_AXIS_UNITS = 3;
  private static final int MAX_VISUAL_SERIES = 24;
  private static final int MAX_SERIES = 50;
  static final String DEFAULT_TITLE = "Kết quả truy vấn";
  static final int MAX_TITLE = 500;
  static final int MAX_LABEL = 500;
  static final int MAX_REASON = 1000;

  private ChartSpecs() {}

  /**
   * Recommendation for a structured semantic query, where no AI is called: the compiler aliases
   * every column with the metric or dimension name. One dimension gives a line chart when it is a
   * time column and a bar (or grouped-bar for several metrics) otherwise; no dimension gives a
   * number; more dimensions stay a table. The result is still checked by {@link #decide}.
   */
  static Map<String, Object> suggest(
      List<String> metrics, List<String> dimensions, Map<String, Object> result) {
    String title =
        String.join(", ", metrics)
            + (dimensions.isEmpty() ? "" : " theo " + String.join(", ", dimensions));
    var series = metrics.stream().map(m -> Json.obj("column", m, "label", m)).toList();
    if (dimensions.isEmpty())
      return metrics.size() <= 6
          ? chart("number", title, null, series, null)
          : table(title, "Tối đa sáu chỉ số có thể hiển thị dưới dạng thẻ.");
    if (dimensions.size() > 1)
      return table(title, "Nhiều chiều phân tích cùng lúc; hiển thị dạng bảng.");
    String x = dimensions.get(0);
    boolean time =
        Json.objects(result.get("columns")).stream()
            .anyMatch(
                c -> Json.str(c, "name").equals(x) && Json.str(c, "semanticRole").equals("TIME"));
    String type = time ? "line" : metrics.size() == 1 ? "bar" : "grouped-bar";
    return chart(type, title, x, series, null);
  }

  static Map<String, Object> decide(Object recommendation, Map<String, Object> result) {
    var columns = Json.objects(result.get("columns"));
    var rows = Json.objects(result.get("rows"));
    var spec = Json.map(recommendation);
    String title = title(spec.get("title"));
    // One numeric value is shown as a KPI card whatever the AI suggested (US-4.3 AC1).
    if (rows.size() == 1
        && columns.size() == 1
        && numeric(columns.get(0))
        && number(rows.getFirst().get(Json.str(columns.getFirst(), "name"))) != null)
      return chart("number", title, null, List.of(series(columns.get(0), null)), null);
    if (!(recommendation instanceof Map<?, ?>))
      return table(title, "AI không gợi ý biểu đồ; hiển thị dạng bảng.");
    String type = Json.str(spec, "type");
    if (!TYPES.contains(type))
      return table(title, "Loại biểu đồ '" + type + "' không được hỗ trợ.");
    if (type.equals("table"))
      return table(
          title,
          spec.get("reason") instanceof String r && !r.isBlank() && r.length() <= MAX_REASON
              ? r
              : null);
    if (rows.isEmpty()) return table(title, "Không có dòng dữ liệu để vẽ biểu đồ.");

    var x = column(columns, spec.get("x"));
    if (x == null && spec.get("x") instanceof String name)
      return table(title, "Cột trục X '" + name + "' không có trong kết quả.");
    if (!(spec.get("series") instanceof List<?> requested)
        || requested.isEmpty()
        || requested.size() > MAX_SERIES)
      return table(title, "Biểu đồ " + type + " cần ít nhất một cột số liệu.");
    List<Map<String, Object>> series = new ArrayList<>();
    Set<String> units = new HashSet<>();
    Set<String> used = new HashSet<>();
    if (x != null) used.add(Json.str(x, "name"));
    for (Object item : requested) {
      var wanted = Json.map(item);
      var col = column(columns, wanted.get("column"));
      if (col == null)
        return table(title, "Cột số liệu '" + wanted.get("column") + "' không có trong kết quả.");
      String name = Json.str(col, "name");
      if (!used.add(name)) return table(title, "Cột '" + name + "' bị dùng lặp lại trong biểu đồ.");
      if (!numeric(col))
        return table(
            title,
            "Cột '" + name + "' kiểu " + col.get("dataType") + " không phải số nên không vẽ được.");
      if (rows.stream().noneMatch(r -> number(r.get(name)) != null))
        return table(title, "Cột '" + name + "' không có giá trị nào để vẽ.");
      String unit = Json.str(col, "unit").strip();
      if (!unit.isEmpty()) units.add(unit);
      series.add(series(col, wanted.get("label")));
    }

    var group = column(columns, spec.get("group"));
    var order = column(columns, spec.get("order"));
    String problem = shape(type, x, group, order, series, rows, units, used);
    if (problem != null) return table(title, problem);
    String xName = x == null || type.equals("number") ? null : Json.str(x, "name");
    var chosen = chart(type, title, xName, series, null);
    if (group != null && (REQUIRED_GROUP.contains(type) || OPTIONAL_GROUP.contains(type)))
      chosen.put("group", group.get("name"));
    if (order != null && numeric(order) && !used.contains(Json.str(order, "name")))
      chosen.put("order", order.get("name"));
    if (type.equals("histogram")
        && spec.get("bins") instanceof Integer bins
        && bins >= 2
        && bins <= 40) chosen.put("bins", bins);
    return chosen;
  }

  /** Shape rules of ChartSpec per type; null when the chart fits. */
  private static String shape(
      String type,
      Map<String, Object> x,
      Map<String, Object> group,
      Map<String, Object> order,
      List<Map<String, Object>> series,
      List<Map<String, Object>> rows,
      Set<String> units,
      Set<String> used) {
    if (x == null && !OPTIONAL_X.contains(type)) return "Biểu đồ " + type + " cần cột cho trục X.";
    if (NUMERIC_X.contains(type) && !numeric(x))
      return "Biểu đồ " + type + " cần cột số liệu cho trục X.";
    if (TIME_X.contains(type)
        && !TIME_TYPES.contains(Json.str(x, "dataType"))
        && !Json.str(x, "semanticRole").equals("TIME"))
      return "Biểu đồ " + type + " cần cột ngày hoặc thời điểm cho trục X.";
    if (REQUIRED_GROUP.contains(type) && group == null)
      return "Biểu đồ " + type + " cần thêm cột nhóm.";
    if (group != null
        && (REQUIRED_GROUP.contains(type) || OPTIONAL_GROUP.contains(type))
        && used.contains(Json.str(group, "name")))
      return "Cột nhóm phải khác cột trục và cột số liệu.";
    if (REQUIRED_ORDER.contains(type)
        && (order == null || !numeric(order) || used.contains(Json.str(order, "name"))))
      return "Biểu đồ " + type + " cần cột số riêng để xác định thứ tự.";
    if (SHARED_AXIS.contains(type) && units.size() > 1)
      return "Các cột chung trục số liệu cần cùng đơn vị.";
    int count = series.size();
    if (MULTI_AXIS.contains(type) && (units.size() > MAX_AXIS_UNITS || count > MAX_VISUAL_SERIES))
      return "Biểu đồ hỗ trợ tối đa 24 chuỗi và ba trục theo đơn vị.";
    return switch (type) {
      case "number" ->
          rows.size() == 1 && count <= 6 ? null : "Thẻ số liệu cần một dòng và tối đa sáu chỉ số.";
      case "grouped-bar", "stacked-bar" ->
          group == null
              ? count >= 2 ? null : requiredSeries(type, 2, true)
              : count == 1 ? null : requiredSeries(type, 1, false);
      case "bubble", "combo" -> count == 2 ? null : requiredSeries(type, 2, false);
      case "candlestick" -> count == 4 ? null : requiredSeries(type, 4, false);
      case "line", "area" -> group != null && count != 1 ? requiredSeries(type, 1, false) : null;
      case "column" -> null;
      case "pie", "donut", "treemap", "pareto", "funnel" ->
          count == 1
              ? shareProblem(type, rows, Json.str(series.getFirst(), "column"))
              : requiredSeries(type, 1, false);
      default -> count == 1 ? null : requiredSeries(type, 1, false);
    };
  }

  private static String requiredSeries(String type, int count, boolean minimum) {
    return "Biểu đồ " + type + " cần " + (minimum ? "ít nhất " : "") + count + " cột số liệu.";
  }

  /** Parts of a whole or sizes need nonnegative data with some positive value. */
  private static String shareProblem(String type, List<Map<String, Object>> rows, String column) {
    boolean positive = false;
    for (var row : rows) {
      BigDecimal value = number(row.get(column));
      if (value == null) continue;
      if (value.signum() < 0)
        return "Biểu đồ " + type + " không dùng giá trị âm ở cột '" + column + "'.";
      positive |= value.signum() > 0;
    }
    return positive ? null : "Biểu đồ " + type + " cần ít nhất một giá trị lớn hơn 0.";
  }

  private static BigDecimal number(Object candidate) {
    if (!(candidate instanceof Number) && !(candidate instanceof String)) return null;
    try {
      return new BigDecimal(candidate.toString());
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  /** Exact name first, then case-insensitive: PostgreSQL folds unquoted aliases to lower case. */
  private static Map<String, Object> column(List<Map<String, Object>> columns, Object wanted) {
    if (!(wanted instanceof String name) || name.isBlank()) return null;
    for (var c : columns) if (Json.str(c, "name").equals(name)) return c;
    var matches = columns.stream().filter(c -> Json.str(c, "name").equalsIgnoreCase(name)).toList();
    return matches.size() == 1 ? matches.get(0) : null;
  }

  private static boolean numeric(Map<String, Object> column) {
    return NUMERIC.contains(Json.str(column, "dataType"));
  }

  private static Map<String, Object> series(Map<String, Object> column, Object label) {
    String text =
        label instanceof String s && !s.isBlank() && s.length() <= MAX_LABEL
            ? s
            : Objects.toString(column.get("label"), Json.str(column, "name"));
    return Json.obj("column", Json.str(column, "name"), "label", text);
  }

  private static String title(Object value) {
    return value instanceof String s && !s.isBlank() && s.length() <= MAX_TITLE ? s : DEFAULT_TITLE;
  }

  private static Map<String, Object> table(String title, String reason) {
    return chart("table", title, null, List.of(), reason);
  }

  private static Map<String, Object> chart(
      String type, String title, String x, List<Map<String, Object>> series, String reason) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("type", type);
    out.put("title", title);
    if (x != null) out.put("x", x);
    out.put("series", series);
    if (reason != null) out.put("reason", reason);
    return out;
  }
}
