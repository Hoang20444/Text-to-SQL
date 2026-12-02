"""Validate narrowly recognized, explicit question constraints against SQL."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlglot import exp
from sqlglot.optimizer.scope import Scope, build_scope

from context_index import normalize_text
from schema_relevance import AmbiguousTableReference, table_mentions

_MONTH = re.compile(r"\b(?:thang|month) (0?[1-9]|1[0-2])(?: nam| of)? (\d{4})\b")
_YEAR = re.compile(r"\b(?:trong nam|cua nam|cho nam|in(?: the year)?|during) (\d{4})\b")
_DATE_OUTPUT = re.compile(
    r'([\w]+)[`"\]]?\s+(?:(?:là|la)\s+)?(?:kiểu|kieu|(?:as\s+)?type)\s+date\b',
    re.IGNORECASE,
)
_ROW_GRAIN = re.compile(
    r"\b(?:one (?:row|record) (?:per|for each)|"
    r"mot (?:dong|ban ghi) (?:cho moi|moi)|"
    r"(?:lay|giu) tung (?:dong|ban ghi))\b"
)
_NO_AGGREGATE = re.compile(r"\b(?:khong gop|khong tong hop|do not aggregate|no aggregation)\b")
_NO_LIMIT = re.compile(r"\b(?:khong lay top|khong gioi han|no limit|without limit|do not limit)\b")
_RAW_CONTEXT = re.compile(
    r"\b(?:raw|source|input|histogram|box ?plot|phan phoi|du lieu goc|quan sat goc)\b"
)
_LIST_CUE = r"(?:trong|thuộc|thuoc|cho|của|cua|in|from)"
_TITLE_START = r"[A-ZÀ-ÖØ-ÞĂĐĨŨƠƯẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸ]"
_VALUE = rf"""(?:'(?:[^'\r\n]|'')+'|"[^"\r\n]+"|{_TITLE_START}[\w-]*(?: {_TITLE_START}[\w-]*)*)"""
_VALUE_END = r"(?=[.;?!\r\n]|$|\s+(?:và|va|and|trả|tra|return|plot|for|theo|group)\b)"
_DATE_TYPES = {
    "DATE",
    "DATETIME",
    "DATETIME2",
    "DATETIMEOFFSET",
    "TIMESTAMP",
    "TIMESTAMPTZ",
    "TIMESTAMP WITH TIME ZONE",
}


class ConstraintMismatch(Exception):
    """A stated requirement is absent from the candidate. Safe for bounded repair."""

    @property
    def diagnostic(self) -> str:
        return (
            str(self)
            + " Return a complete corrected candidate without changing other requirements."
        )


class AmbiguousConstraint(Exception):
    """The request supplies incompatible periods or multiple date fields."""


@dataclass(frozen=True)
class Column:
    schema: str
    table: str
    name: str

    @property
    def qualified(self) -> str:
        return f"{self.schema}.{self.table}.{self.name}"


@dataclass(frozen=True)
class CalendarPeriod:
    column: Column
    start: date
    end: date
    monthly: bool
    date_column: bool


@dataclass(frozen=True)
class RequestedConstraints:
    period: CalendarPeriod | None = None
    category: tuple[Column, frozenset[str]] | None = None
    row_grain: bool = False
    no_limit: bool = False
    date_output: str | None = None
    date_columns: tuple[Column, ...] = ()

    def prompt_data(self) -> dict[str, Any]:
        result: dict[str, Any] = {}
        if self.period:
            result["calendarFilter"] = {
                "column": self.period.column.qualified,
                "startInclusive": self.period.start.isoformat(),
                "endExclusive": self.period.end.isoformat(),
            }
        if self.category:
            column, values = self.category
            result["categoryFilter"] = {"column": column.qualified, "values": sorted(values)}
        if self.row_grain:
            result["grain"] = "one row per source observation; no aggregation or deduplication"
        if self.no_limit:
            result["rowLimit"] = "no SQL TOP, LIMIT, OFFSET, or FETCH"
        if self.date_output:
            result["dateOutput"] = self.date_output
        return result


def recognize_constraints(question: str, context: dict[str, Any]) -> RequestedConstraints:
    question = re.split(r"(?:^|\n)Follow-up question:\s*", question)[-1]
    # Literal contents must never become a period, grain directive or table mention.
    normalized = normalize_text(re.sub(r"'(?:[^']|'')*'", " ", question))
    tables = context.get("tables", [])
    try:
        positions = table_mentions(question, tables, allow_fuzzy=False).positions
    except AmbiguousTableReference:
        positions = frozenset()
    relevant = [tables[p] for p in sorted(positions)] or tables
    columns = [
        (Column(table["schema"], table["name"], column["name"]), column["dataType"].upper())
        for table in relevant
        if table.get("queryable") is not False
        for column in table["columns"]
    ]
    period = _period(normalized, columns)
    category = _category(question, columns)
    date_output = _DATE_OUTPUT.search(question)
    row_cue = _ROW_GRAIN.search(normalized)
    grain = bool(_NO_AGGREGATE.search(normalized))
    if row_cue:
        target = normalized[row_cue.end() :].strip()
        table_names = {
            normalize_text(name)
            for table in relevant
            for name in (table["name"], table.get("logicalName"))
            if name
        }
        grain |= bool(_RAW_CONTEXT.search(normalized)) or any(
            re.match(r"(?:the )?" + re.escape(name) + r"s?\b", target) for name in table_names
        )
    return RequestedConstraints(
        period=period,
        category=category,
        row_grain=grain,
        no_limit=bool(_NO_LIMIT.search(normalized)),
        date_output=date_output.group(1) if date_output else None,
        date_columns=(
            tuple(column for column, kind in columns if kind == "DATE") if date_output else ()
        ),
    )


def _period(question, columns):
    months = {(int(year), int(month)) for month, year in _MONTH.findall(question)}
    years = {int(year) for year in _YEAR.findall(question)}
    if not months and not years:
        return None
    # Treat an explicitly comparative, multi-period question as a general query.
    if len(months) > 1 or len(years) > 1 or len(set(re.findall(r"\b\d{4}\b", question))) > 1:
        return None
    year, month = next(iter(months)) if months else (next(iter(years)), 1)
    if not 1753 <= year <= 9998:
        return None
    if months and years and year not in years:
        raise AmbiguousConstraint("The specified month and year do not agree.")
    temporal = [column for column, kind in columns if kind in _DATE_TYPES]
    named = [
        column
        for column in temporal
        if re.search(r"\b" + re.escape(normalize_text(column.name)) + r"\b", question)
    ]
    if len(named) > 1:
        raise AmbiguousConstraint("The period could use more than one named date column.")
    if not named and len(temporal) > 1:
        # Missing a date role is an important clarification for an explicitly bounded report.
        raise AmbiguousConstraint("Choose the date column for the requested period.")
    if not temporal:
        return None
    start = date(year, month, 1)
    end = date(year + (month == 12), month % 12 + 1, 1) if months else date(year + 1, 1, 1)
    column = (named or temporal)[0]
    return CalendarPeriod(column, start, end, bool(months), (column, "DATE") in columns)


def _category(question, columns):
    candidates = []
    for column, kind in columns:
        name = rf"(?i:(?<!\w){re.escape(column.name)}(?!\w))"
        if kind in {"STRING", "VARCHAR", "NVARCHAR", "CHAR", "TEXT"} and re.search(name, question):
            candidates.append((column, name))
    # A named string field gives the list its meaning. Commas/conjunctions and quoted
    # or conventional title-case values bound the tokens independently of dialect.
    value_list = (
        rf"(?P<values>{_VALUE}(?:\s*,\s*{_VALUE})*(?:\s*(?:,?\s+(?i:and|và|va))\s+{_VALUE})?)"
        + _VALUE_END
    )
    options = [
        (column, match)
        for column, name in candidates
        if (match := re.search(name + rf"[`\]\"]?\s+(?i:{_LIST_CUE})\s+" + value_list, question))
    ]
    if not options and len(candidates) == 1:
        # A single named string field can also be followed by a separate filter clause.
        fallback = r"(?i:\b(?:giới hạn|gioi han|của|cua|limited to|only)\s+)" + value_list
        if match := re.search(fallback, question):
            options.append((candidates[0][0], match))
    if len(options) != 1:
        return None
    column, found = options[0]
    values = frozenset(
        value.group().strip("'\"").replace("''", "'")
        for value in re.finditer(_VALUE, found.group("values"))
    )
    return (
        (column, values) if 2 <= len(values) <= 12 and all(len(v) <= 80 for v in values) else None
    )


def _matches_column(node, scope: Scope, column: Column) -> bool:
    if not isinstance(node, exp.Column) or node.name.casefold() != column.name.casefold():
        return False
    selected = {alias: source for alias, (_, source) in scope.selected_sources.items()}
    sources = [selected.get(node.table)] if node.table else list(selected.values())
    if len(sources) != 1 or not isinstance(sources[0], exp.Table):
        return False
    table = sources[0]
    return table.name.casefold() == column.table.casefold() and (
        not table.db or table.db.casefold() == column.schema.casefold()
    )


def _date_projection(name, scope, date_columns, visited=frozenset()):
    if scope in visited:
        return False
    selected = next(
        (
            item
            for item in scope.expression.expressions
            if isinstance(item, (exp.Alias, exp.Column)) and item.alias_or_name.casefold() == name
        ),
        None,
    )
    value = selected.this if isinstance(selected, exp.Alias) else selected
    if isinstance(value, (exp.Cast, exp.Convert)):
        return value.to.is_type(exp.DataType.Type.DATE)
    if isinstance(value, (exp.Date, exp.TsOrDsToDate)):
        return True
    if not isinstance(value, exp.Column):
        return False
    if any(_matches_column(value, scope, column) for column in date_columns):
        return True
    sources = [
        source
        for alias, (_, source) in scope.selected_sources.items()
        if not value.table or value.table == alias
    ]
    return (
        len(sources) == 1
        and isinstance(sources[0], Scope)
        and _date_projection(value.name.casefold(), sources[0], date_columns, visited | {scope})
    )


def _predicates(node):
    if isinstance(node, exp.Paren):
        yield from _predicates(node.this)
    elif isinstance(node, exp.And):
        yield from _predicates(node.this)
        yield from _predicates(node.expression)
    else:
        yield node


def _category_values(node, scope, column):
    if isinstance(node, exp.Paren):
        return _category_values(node.this, scope, column)
    if isinstance(node, exp.Or):
        left = _category_values(node.this, scope, column)
        right = _category_values(node.expression, scope, column)
        return left | right if left and right else set()
    if isinstance(node, exp.In) and _matches_column(node.this, scope, column):
        if node.expressions and all(
            isinstance(x, exp.Literal) and x.is_string for x in node.expressions
        ):
            return {x.this for x in node.expressions}
    if isinstance(node, exp.EQ):
        for field, value in ((node.this, node.expression), (node.expression, node.this)):
            if (
                _matches_column(field, scope, column)
                and isinstance(value, exp.Literal)
                and value.is_string
            ):
                return {value.this}
    return set()


def _literal_date(node):
    if isinstance(node, (exp.Cast, exp.Convert)):
        if not node.to.is_type(
            exp.DataType.Type.DATE, exp.DataType.Type.TIMESTAMP, exp.DataType.Type.DATETIME
        ):
            return None
        node = node.this if isinstance(node, exp.Cast) else node.expression
    if not isinstance(node, exp.Literal) or not node.is_string:
        return None
    value = node.this
    if not re.fullmatch(r"\d{8}|\d{4}-\d{2}-\d{2}(?:[ T]00:00:00(?:\.0+)?)?", value):
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def _date_part(node, scope, column):
    if isinstance(node, exp.Extract) and _matches_column(node.expression, scope, column):
        return node.this.name.casefold()
    if isinstance(node, (exp.Year, exp.Month)):
        value = node.this
        while isinstance(value, exp.TsOrDsToDate):
            value = value.this
        if _matches_column(value, scope, column):
            return "year" if isinstance(node, exp.Year) else "month"
    return ""


def _calendar_field(node, scope, period, *, require_date=False):
    if isinstance(node, exp.Cast) and node.to.is_type(exp.DataType.Type.DATE):
        return _matches_column(node.this, scope, period.column)
    if isinstance(node, (exp.Date, exp.TsOrDsToDate)) and len(list(node.iter_expressions())) == 1:
        return _matches_column(node.this, scope, period.column)
    return (not require_date or period.date_column) and _matches_column(node, scope, period.column)


def _period_ok(predicates, scope, period):
    start_ok = end_ok = year_ok = month_ok = False
    for node in predicates:
        if isinstance(node, exp.Between) and _calendar_field(
            node.this, scope, period, require_date=True
        ):
            if _literal_date(node.args.get("low")) == period.start and _literal_date(
                node.args.get("high")
            ) == period.end - timedelta(days=1):
                return True
        elif isinstance(node, (exp.GTE, exp.LT)):
            if _calendar_field(node.this, scope, period):
                value = _literal_date(node.expression)
                start_ok |= isinstance(node, exp.GTE) and value == period.start
                end_ok |= isinstance(node, exp.LT) and value == period.end
        elif isinstance(node, (exp.LTE, exp.GT)):
            if _calendar_field(node.expression, scope, period):
                value = _literal_date(node.this)
                start_ok |= isinstance(node, exp.LTE) and value == period.start
                end_ok |= isinstance(node, exp.GT) and value == period.end
        elif isinstance(node, exp.EQ):
            for field, number in ((node.this, node.expression), (node.expression, node.this)):
                if not isinstance(number, exp.Literal) or not number.is_int:
                    continue
                part = _date_part(field, scope, period.column)
                year_ok |= part == "year" and int(number.this) == period.start.year
                month_ok |= part == "month" and int(number.this) == period.start.month
    return (start_ok and end_ok) or (year_ok and (not period.monthly or month_ok))


def validate_constraints(ast: exp.Expression, constraints: RequestedConstraints) -> None:
    if not constraints.prompt_data():
        return
    if not isinstance(ast, exp.Select):
        raise ConstraintMismatch(
            "Return a provable SELECT for the explicitly requested row bounds."
        )
    scope = build_scope(ast)
    scopes = []
    # An outer single-source projection over a CTE or derived table can preserve the inner
    # filter. An unrelated subquery, UNION branch or joined source cannot prove it.
    while scope is not None and isinstance(scope.expression, exp.Select) and scope not in scopes:
        scopes.append(scope)
        sources = [source for _, source in scope.selected_sources.values()]
        scope = sources[0] if len(sources) == 1 and isinstance(sources[0], Scope) else None
    if constraints.no_limit and any(
        item.expression.args.get("limit") or item.expression.args.get("offset") for item in scopes
    ):
        raise ConstraintMismatch(
            "The question explicitly requests all matching rows without a SQL limit."
        )
    if constraints.row_grain:
        for item in scopes:
            select = item.expression
            grouped = select.args.get("group") or select.args.get("distinct")
            measures = any(
                not isinstance(aggregate.parent, exp.Window)
                for selected in select.expressions
                for aggregate in selected.find_all(exp.AggFunc)
                if aggregate.find_ancestor(exp.Select) is select
            )
            if grouped or measures:
                raise ConstraintMismatch(
                    "The question requires one raw row per source observation."
                )
    if constraints.date_output:
        name = constraints.date_output.casefold()
        if not scopes or not _date_projection(name, scopes[0], constraints.date_columns):
            raise ConstraintMismatch("Return the named date result with an explicit DATE cast.")
    filtered = [
        (item, list(_predicates(where.this)))
        for item in scopes
        if (where := item.expression.args.get("where")) is not None
    ]
    if constraints.period and not any(
        _period_ok(predicates, item, constraints.period) for item, predicates in filtered
    ):
        raise ConstraintMismatch(
            "Apply the exact requested calendar period to the named date column."
        )
    if constraints.category:
        column, values = constraints.category
        if not any(
            _category_values(predicate, item, column) == values
            for item, predicates in filtered
            for predicate in predicates
        ):
            raise ConstraintMismatch(
                "Filter the named physical column to the exact requested values."
            )
