"""Selected chart output contracts for the model prompt."""

import re

from sqlglot import exp
from sqlglot.optimizer.scope import Scope, build_scope

from context_index import normalize_text

_CONTRACTS = {
    "grouped-bar": (
        ("cot nhom", "cot theo nhom", "grouped bar", "grouped columns"),
        "Long results use x=category, group=series label and one numeric series. "
        "Keep every requested category/group pair. Wide results use one numeric series per column.",
    ),
    "stacked-bar": (
        ("cot chong", "stacked bar", "stacked columns"),
        "Use x=category, group=component and one numeric additive measure for long results. "
        "One row per category/component. Preserve zero, NULL and signed changes.",
    ),
    "histogram": (
        ("histogram", "phan phoi tan suat"),
        "Return one row per observation. Use one numeric series without x. "
        "No COUNT, GROUP BY or LIMIT just for the chart.",
    ),
    "scatter": (
        ("scatter plot", "scatterplot", "scatter", "bieu do phan tan"),
        "Return one row per requested observation. Use the numeric x and one numeric y series. "
        "Preserve the requested group as a separate column when present.",
    ),
    "bubble": (
        ("bubble chart", "bieu do bong bong"),
        "Return numeric x, y and size for each requested observation. "
        "Chart uses x and two series in order: y, size. Keep requested labels in SQL.",
    ),
    "heatmap": (
        ("heatmap", "ma tran nhiet", "ban do nhiet"),
        "Return two dimensions and one numeric measure, one row per dimension pair. "
        "Chart uses x for the first dimension, group for the second and one numeric series.",
    ),
    "combo": (
        ("cot ket hop duong", "combo chart", "bieu do combo"),
        "Return one row per requested category or date, with separate bar and line values. "
        "Chart uses x and ordered series: bar, line, then optional second bar. "
        "For a requested running total of period totals, group first, then apply the window to those totals. "
        "Use one CTE for period and period total, then select both and the running total "
        "in the outer SELECT. Apply the window there so neither base column is lost.",
    ),
    "treemap": (
        ("treemap", "ban do cay"),
        "Return one nonnegative contribution per requested item and parent. "
        "Chart uses x=item, optional group=parent and one size series. Keep all requested contributors.",
    ),
    "waterfall": (
        ("waterfall", "thac nuoc", "cau noi tang giam"),
        "Return ordered changes. Map x=step, order=unique numeric order and one signed change series. "
        "Keep the actual difference between comparison periods, not the prior period amount.",
    ),
    "pareto": (
        ("pareto",),
        "Return the full group-level positive or zero contributions. "
        "Use x=group label and one measure series. Do not replace contributions with cumulative shares.",
    ),
    "box": (
        ("box plot", "boxplot", "hop phan phoi", "hop phan bo"),
        "For raw samples return one row per source observation with numeric sample, "
        "primary group and optional secondary group. Do not replace individual samples with group averages.",
    ),
    "funnel": (
        ("funnel", "bieu do pheu", "pheu mua lai", "pheu chuyen doi"),
        "Preserve one population and its ordered stages. Return every requested stage including zero, "
        "x=stage label, order=numeric stage order and one count series. A repeat-event funnel "
        "first counts events per entity, then counts entities meeting each threshold. "
        "For numeric thresholds, use the threshold itself as the order value, not its list "
        "position. From the per-entity counts, emit one aggregate SELECT per threshold with "
        "COUNT(CASE WHEN event_count >= threshold THEN 1 END), combined with UNION ALL. "
        "This returns zero even for a threshold nobody meets.",
    ),
    "bump": (
        ("bump chart", "bump", "bieu do thay doi thu hang"),
        "Return all requested period/entity pairs, with x=period, group=entity and one original metric series. "
        "Keep the original values for tooltips; the chart derives within-period ranks. "
        "Do not rank or filter the SQL result. For a requested year period, group the whole "
        "calendar year together. When DATE is requested, explicitly output January 1 of each "
        "year, not the original observation date.",
    ),
    "candlestick": (
        ("candlestick", "ohlc", "nen ohlc"),
        "Return one row per observed trading period with genuine OHLC values from the same series. "
        "Chart series order is open, high, low, close. Keep any requested volume in a separate column.",
    ),
    "anomaly": (
        ("anomaly chart", "bieu do bat thuong"),
        "Return daily values for all requested dates. The chart computes the chosen detection statistic. "
        "Do not fabricate values for unobserved dates.",
    ),
    "calendar": (
        ("calendar heatmap", "lich nhiet"),
        "Return at most one row per date with x=actual date and one numeric daily measure. "
        "Keep the requested period and daily grain.",
    ),
}

_EXPLICIT_OUTPUTS = re.compile(
    r"(?im)(?:^|[.;]\s*|\n)(?:trả|tra|return|output)\s+"
    r"(?:các cột\s+|the columns\s+)?((?:\([^()\n]*\)|[^;.!?()\n])+)"
)
_ALIAS = re.compile(
    r"(?i)^`?([a-z_][a-z_0-9]*)`?"
    r"(?:\s+(?:(?:là|la)\s+)?(?:kiểu|kieu|type)\s+date)?(?:\s*\([^()]*\))?$"
)
_ORDERED_THRESHOLDS = re.compile(
    r"\b(?:[íi]t nh[ấa]t|at least)\s+"
    r"((?:\d+\s*,\s*){1,10}\d+(?:\s*,?\s+(?:v[àa]|and)\s+\d+)?)\b"
    r"(?!\s*(?:,\s*(?:(?:v[àa]|and)\s+)?\d|(?:v[àa]|and)\s+\d|[.\-]\d))",
    re.IGNORECASE,
)


def chart_output_aliases(question: str) -> tuple[str, ...]:
    """Use an explicit comma-delimited output list, never infer aliases from prose."""
    question = re.split(r"(?:^|\n)Follow-up question:\s*", question)[-1]
    if not requested_chart_contract(question):
        return ()
    for match in _EXPLICIT_OUTPUTS.finditer(question):
        # Single prose words can occur in ordinary questions, especially English.
        # Require a comma-separated list outside annotations.
        text = re.sub(r"\([^()]*\)", "", match[1])
        if "," not in text:
            continue
        parts = re.split(r",\s*|\s+(?:và|va|and)\s+", text)
        aliases = [_ALIAS.fullmatch(part.strip()) for part in parts]
        if any(alias is None for alias in aliases):
            continue
        names = tuple(alias[1] for alias in aliases if alias is not None)
        if len(set(name.casefold() for name in names)) == len(names):
            return names
    return ()


def chart_from_output(kind: str, outputs: tuple[str, ...], proposed: dict) -> dict | None:
    """Ground a chart hint in declared column roles without rewriting its query."""
    if not outputs or "*" in outputs:
        return None
    by_name = {alias.casefold(): alias for alias in outputs}
    if len(by_name) != len(outputs):
        return None
    title = proposed.get("title") or "Kết quả truy vấn"
    series = proposed.get("series") or []

    def resolve(alias):
        return by_name.get(alias.casefold()) if isinstance(alias, str) else None

    def valid_shape(x, group, order, count):
        if x is None and kind not in {"box", "histogram"}:
            return False
        if kind in {"heatmap", "bump"} and group is None:
            return False
        if kind in {"funnel", "waterfall"} and order is None:
            return False
        if kind in {"combo", "bubble"}:
            return count == 2
        if kind == "candlestick":
            return count == 4
        if kind in {"stacked-bar", "grouped-bar"}:
            return count == 1 if group else count >= 2
        return count >= 1

    if proposed.get("type") == kind and series:
        references = [proposed.get(field) for field in ("x", "group", "order")]
        names = [resolve(item.get("column")) for item in series]
        defined = [resolve(alias) for alias in references if alias is not None]
        bar_names = {"value", "revenue", "sales", "total_sales", "amount"}
        line_names = {"running_revenue", "running_total", "cumulative_total"}
        reversed_combo = (
            kind == "combo"
            and len(names) == 2
            and all(names)
            and names[0].casefold() in line_names
            and names[1].casefold() in bar_names
        )
        if (
            not reversed_combo
            and all((*defined, *names))
            and len(set((*defined, *names))) == len(defined) + len(names)
            and valid_shape(*references, len(names))
        ):
            return {
                **proposed,
                **dict(zip(("x", "group", "order"), map(resolve, references))),
                "series": [{**item, "column": name} for item, name in zip(series, names)],
            }

    def named(*options):
        matching = [by_name[option] for option in options if option in by_name]
        return matching[0] if len(matching) == 1 else None

    def spec(x, values, group=None, order=None):
        used = [value for value in (x, *values, group, order) if value is not None]
        if any(value is None for value in values) or len(set(used)) != len(used):
            return None
        return {
            "type": kind,
            "title": title,
            "x": x,
            "group": group,
            "order": order,
            "series": [{"column": value, "label": value} for value in values],
        }

    period = named("period", "month", "year", "date", "day")
    value = named("value", "revenue", "sales", "total_sales", "amount")
    category = named("category", "country", "genre", "group", "segment")
    if kind in {"stacked-bar", "grouped-bar", "bump"} and len(outputs) == 3 and period and category:
        return spec(period, [value], group=category)
    if kind == "pareto" and len(outputs) == 2 and category:
        return spec(category, [value])
    if kind == "combo" and len(outputs) == 3 and period:
        return spec(period, [value, named("running_revenue", "running_total", "cumulative_total")])
    if kind == "funnel" and len(outputs) == 3:
        stage = named("stage", "step", "stage_name")
        order = named("stage_order", "step_order", "step_number")
        count = named("customers", "customer_count", "count", "participants")
        if stage and order:
            return spec(stage, [count], order=order)
    return None


def repair_window_projection(query: exp.Expression, aliases: tuple[str, ...]) -> bool:
    """Carry explicitly requested outputs through a projection-only window stage."""
    outer = build_scope(query)
    if outer is None or not isinstance(outer.expression, exp.Select):
        return False
    link = list(outer.selected_sources.values())
    if len(link) != 1 or not isinstance(link[0][1], Scope):
        return False
    _, stage = link[0]
    stage_select = stage.expression
    if (
        stage.scope_type.name != "CTE"
        or stage.outer_columns
        or sum(
            stage is value
            for scope in outer.cte_scopes + [outer]
            for _, value in scope.selected_sources.values()
        )
        != 1
        or not isinstance(stage_select, exp.Select)
        or not any(
            isinstance(item.this, exp.Window)
            for item in stage_select.expressions
            if isinstance(item, exp.Alias)
        )
        or any(
            stage_select.args.get(key) is not None
            for key in (
                "group",
                "distinct",
                "having",
                "qualify",
                "joins",
                "where",
                "limit",
                "offset",
            )
        )
    ):
        return False
    inputs = list(stage.selected_sources.values())
    if len(inputs) != 1 or not isinstance(inputs[0][1], Scope):
        return False
    base = inputs[0][1]
    if not isinstance(base.expression, exp.Select):
        return False
    visible = set(stage_select.named_selects)
    upstream = set(base.outer_columns or base.expression.named_selects)
    if (
        "*" in upstream
        or "*" in visible
        or len(visible) != len(stage_select.expressions)
        or len(upstream) != len(base.outer_columns or base.expression.named_selects)
        or any(
            isinstance(agg, exp.AggFunc) and not isinstance(agg.parent, exp.Window)
            for selected in stage_select.expressions
            for agg in selected.walk()
        )
    ):
        return False
    restored = {}
    for selected in outer.expression.expressions:
        column = selected.unalias()
        if not isinstance(column, exp.Column) or column.table or not column.name:
            continue
        if column.name in upstream - visible and selected.alias_or_name in aliases:
            restored[column.name] = column.copy()
    for name in sorted(restored):
        stage_select.append("expressions", restored[name])
    return bool(restored)


def funnel_thresholds(question: str) -> tuple[int, ...]:
    question = re.split(r"(?:^|\n)Follow-up question:\s*", question)[-1]
    source = re.sub(r"'(?:[^']|'')*'|\"[^\"]*\"", " ", question)
    matches = list(_ORDERED_THRESHOLDS.finditer(source))
    if len(matches) != 1:
        return ()
    match = matches[0]
    parts = re.findall(r"\d+", match[1])
    if any(len(value) > 6 for value in parts):
        return ()
    values = tuple(map(int, parts))
    return values if tuple(sorted(set(values))) == values else ()


def restrict_funnel_stages(query: exp.Expression, thresholds: tuple[int, ...]) -> bool:
    """Enforce an explicitly requested numeric stage order on the final projection."""
    if not thresholds or not isinstance(query, exp.Select):
        return False
    if any(
        query.args.get(key) is not None
        for key in ("group", "distinct", "having", "qualify", "joins", "limit", "offset")
    ) or any(not isinstance(item.unalias(), exp.Column) for item in query.expressions):
        return False
    scope = build_scope(query)
    sources = [source for _, source in scope.selected_sources.values()] if scope else []
    if len(sources) != 1 or not isinstance(sources[0], Scope):
        return False
    stages = [
        item.unalias()
        for item in query.expressions
        if item.alias_or_name.casefold() in {"stage_order", "step_order", "step_number"}
    ]
    if len(stages) != 1 or not isinstance(stages[0], exp.Column):
        return False
    column = stages[0]
    predicate = column.copy().isin(*[exp.Literal.number(value) for value in thresholds])
    query.where(predicate, copy=False)
    return True


def repair_numeric_year(query: exp.Expression, question: str) -> bool:
    """Preserve a requested numeric year when the candidate projects a formatted year."""
    cue = re.search(
        r"\b([a-z_][a-z_0-9]*)\s*\(\s*(?:năm dạng số|nam dang so|numeric year)\s*\)",
        question,
        re.IGNORECASE,
    )
    if not cue or not isinstance(query, exp.Select):
        return False
    name = cue[1].casefold()
    items = [item for item in query.expressions if item.alias_or_name.casefold() == name]
    if len(items) != 1 or not isinstance(items[0], exp.Alias):
        return False
    value = items[0].this
    if (
        not isinstance(value, exp.TimeToStr)
        or value.text("format") != "%Y"
        or not isinstance(value.this, (exp.Column, exp.Cast))
        or (isinstance(value.this, exp.Cast) and not isinstance(value.this.this, exp.Column))
    ):
        return False
    replacement = exp.cast(
        exp.Extract(this=exp.Var(this="YEAR"), expression=value.this.copy()),
        "INT",
    )
    group = query.args.get("group")
    matching_keys = [key for key in group.expressions if key == value] if group else []
    value.replace(replacement)
    for key in matching_keys:
        key.replace(replacement.copy())
    return True


def calendar_year_start(query: exp.Expression, output: str) -> str:
    """Verify or repair the named year output without relying on unrelated CTEs."""
    scope = build_scope(query)
    while scope is not None and isinstance(scope.expression, exp.Select):
        projections = [
            (index, item)
            for index, item in enumerate(scope.expression.expressions, 1)
            if item.alias_or_name.casefold() == output.casefold()
        ]
        if len(projections) != 1:
            return "invalid"
        index, item = projections[0]
        value = item.unalias()
        group = scope.expression.args.get("group")
        if group is not None and isinstance(value, exp.Cast):
            if not value.to.is_type(exp.DataType.Type.DATE):
                return "invalid"
            date_value = value.this
            year_truncated = (
                isinstance(date_value, (exp.DateTrunc, exp.TimestampTrunc))
                and str(date_value.args.get("unit")).casefold().strip("'") == "year"
            )
            date_source = date_value.this if year_truncated else date_value
            if not isinstance(date_source, exp.Column):
                return "invalid"
            direct_keys = [key for key in group.expressions if key == value]
            through_output = any(
                isinstance(key, exp.Column)
                and not key.table
                and key.name.casefold() == output.casefold()
                or isinstance(key, exp.Literal)
                and key.is_int
                and int(key.this) == index
                for key in group.expressions
            )
            if not direct_keys and not through_output:
                return "invalid"
            if any(
                key not in direct_keys
                and any(column == date_source for column in key.find_all(exp.Column))
                for key in group.expressions
            ):
                return "invalid"
            if year_truncated:
                return "valid"
            value.set(
                "this",
                exp.TimestampTrunc(this=value.this.copy(), unit=exp.Var(this="YEAR")),
            )
            for key in direct_keys:
                key.replace(value.copy())
            return "repaired"
        sources = [source for _, source in scope.selected_sources.values()]
        if (
            not isinstance(value, exp.Column)
            or len(sources) != 1
            or not isinstance(sources[0], Scope)
        ):
            return "invalid"
        output = value.name
        scope = sources[0]
    return "invalid"


def requested_chart_contract(question: str) -> tuple[str, str] | None:
    # Ignore quoted data literals and the previous question in a follow-up.
    question = re.split(r"(?:^|\n)Follow-up question:\s*", question)[-1]
    question = re.sub(r"'(?:[^']|'')*'|\"[^\"]*\"", " ", question)
    source = " " + re.sub(r"[^a-z0-9]+", " ", normalize_text(question)).strip() + " "
    matches = [
        (kind, phrase)
        for kind, (phrases, _) in _CONTRACTS.items()
        for phrase in phrases
        if f" {phrase} " in source
    ]
    kinds = {
        kind
        for kind, phrase in matches
        if not any(other != phrase and f" {phrase} " in f" {other} " for _, other in matches)
    }
    if len(kinds) != 1:
        return None
    kind = kinds.pop()
    return kind, _CONTRACTS[kind][1]
