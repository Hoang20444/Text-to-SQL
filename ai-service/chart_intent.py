"""Selected chart output contracts for the model prompt."""

import re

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
        "For a requested running total of period totals, group first, then apply the window to those totals.",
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
        "x=stage label, order=numeric stage order and one count series.",
    ),
    "bump": (
        ("bump chart", "bump", "bieu do thay doi thu hang"),
        "Return all requested period/entity pairs, with x=period, group=entity and one original metric series. "
        "Keep the original values for tooltips; the chart derives within-period ranks.",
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
