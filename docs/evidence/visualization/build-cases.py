"""Read-only SQL evidence and independent browser fixtures for all 22 charts."""

import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
from copy import deepcopy
from datetime import date
from decimal import Decimal
from pathlib import Path
from statistics import median
from urllib.request import urlopen

from fixtures import FIXTURES
from weather_qa import weather_cases

EVIDENCE = Path(__file__).resolve().parent
AAPL_URL = (
    "https://raw.githubusercontent.com/plotly/datasets/"
    "0c447c47b757ad74edecab31f0d72f849d2e67c2/finance-charts-apple.csv"
)
AAPL_SHA256 = "24c7604edfd5afe862ddb9f9535e2fd7351f43711bfc442bca52055e15e37bcd"

CASES = {
    "column": ("category", ["revenue"], {}),
    "line": ("period", ["revenue"], {}),
    "pie": ("category", ["revenue"], {}),
    "donut": ("category", ["revenue"], {}),
    "area": ("period", ["usa", "canada", "france"], {}),
    "number": (None, ["revenue", "invoices", "buyers", "average_invoice"], {}),
    "grouped-bar": ("period", ["revenue"], {"group": "category"}),
    "stacked-bar": ("period", ["revenue"], {"group": "category"}),
    "scatter": ("duration", ["bytes"], {"group": "media"}),
    "histogram": (None, ["revenue"], {"bins": 8}),
    "heatmap": ("period", ["revenue"], {"group": "category"}),
    "bubble": ("duration", ["bytes", "tracks"], {}),
    "combo": ("period", ["revenue", "invoices"], {}),
    "treemap": ("media", ["tracks"], {"group": "category"}),
    "waterfall": ("category", ["change"], {"order": "stage_order"}),
    "pareto": ("category", ["revenue"], {}),
    "box": ("category", ["revenue"], {}),
    "funnel": ("category", ["buyers"], {"order": "stage_order"}),
    "bump": ("period", ["revenue"], {"group": "category"}),
    "candlestick": ("period", ["open", "high", "low", "close"], {}),
    "anomaly": ("period", ["revenue"], {}),
    "calendar": ("period", ["revenue"], {}),
}

LABELS = {
    "revenue": ("Doanh số", "USD"),
    "change": ("Chênh lệch", "USD"),
    "invoices": ("Hóa đơn", "hóa đơn"),
    "buyers": ("Khách mua", "khách"),
    "tracks": ("Số bài", "bài"),
    "bytes": ("Dung lượng", "MB"),
    "duration": ("Thời lượng", "giây"),
    "average_invoice": ("Giá trị trung bình", "USD"),
    "usa": ("Mỹ", "USD"),
    "canada": ("Canada", "USD"),
    "france": ("Pháp", "USD"),
    "volume": ("Khối lượng", "cổ phiếu"),
    "open": ("Mở cửa", "USD"),
    "high": ("Cao nhất", "USD"),
    "low": ("Thấp nhất", "USD"),
    "close": ("Đóng cửa", "USD"),
    "stage_order": ("Thứ tự bước", None),
    "category": ("Hạng mục", None),
    "period": ("Kỳ", None),
    "media": ("Loại media", None),
    "movement": ("Loại biến động", None),
}

NUMERIC_FIELDS = {name for name, (_, unit) in LABELS.items() if unit} | {"stage_order"}
EXPECTED = {
    "column": 5,
    "line": 24,
    "pie": 5,
    "donut": 5,
    "area": 12,
    "number": 1,
    "grouped-bar": 15,
    "stacked-bar": 15,
    "histogram": 412,
    "heatmap": 84,
    "combo": 24,
    "waterfall": 7,
    "pareto": 5,
    "funnel": 4,
    "bump": 25,
    "candlestick": 22,
    "anomaly": 28,
}


def load_sql():
    statements = {}
    for name in ["chinook-qa.sql", "finance-qa.sql"]:
        content = (EVIDENCE / name).read_text(encoding="utf-8")
        for kind, question, body in re.findall(
            r"^-- \d\d ([a-z-]+)\n-- ([^\n]+)\n(.*?)(?=^-- \d\d |\Z)",
            content,
            flags=re.MULTILINE | re.DOTALL,
        ):
            statements[kind] = (question, body.strip().removesuffix(";"))
    if set(statements) != set(CASES) or set(CASES) != set(FIXTURES):
        raise ValueError("The SQL, fixture and chart mapping inventories differ.")
    return statements


def stock_table(path):
    if path:
        content = path.read_bytes()
    else:
        with urlopen(AAPL_URL, timeout=30) as source:
            content = source.read()
    if hashlib.sha256(content).hexdigest() != AAPL_SHA256:
        raise ValueError("Unexpected SHA-256 for Plotly's pinned AAPL example data.")
    rows = csv.DictReader(io.StringIO(content.decode("utf-8")))
    entries = []
    for row in rows:
        day = date.fromisoformat(row["Date"])
        if not date(2017, 1, 18) <= day <= date(2017, 2, 16):
            continue
        prices = [Decimal(row[f"AAPL.{name}"]) for name in ("Open", "High", "Low", "Close")]
        if not all(price.is_finite() for price in prices):
            raise ValueError("Invalid AAPL OHLC")
        values = ", ".join(format(price, "f") for price in prices)
        entries.append(f"(DATE '{day.isoformat()}', {values}, {int(row['AAPL.Volume'])})")
    return (
        "WITH aapl(trading_day, open, high, low, close, volume) AS (VALUES\n"
        + ",\n".join(entries)
        + ")\n"
    )


def sql_rows(sql, args, prefix=""):
    query = "BEGIN READ ONLY;\nSELECT json_agg(row_to_json(result)) FROM (\n"
    query += prefix + sql + "\n) result;\nROLLBACK;\n"
    command = [
        "docker",
        "exec",
        "-i",
        args.container,
        "sh",
        "-c",
        'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1"',
        "psql",
        args.database,
    ]
    try:
        result = subprocess.run(command, input=query, text=True, capture_output=True, check=True)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(error.stderr) from error
    return json.loads(result.stdout, parse_float=str)


def verify_sql(kind, rows):
    if not rows:
        raise ValueError(f"{kind}: empty SQL result")
    if kind in EXPECTED and len(rows) != EXPECTED[kind]:
        raise ValueError(f"{kind}: got {len(rows)} rows, expected {EXPECTED[kind]}")
    if kind == "funnel":
        counts = [row["buyers"] for row in rows]
        assert counts == [59, 14, 8, 3], counts
        return {"stageCounts": counts}
    if kind == "bump":
        leaders = {
            year: max(
                (row for row in rows if row["period"].startswith(year)),
                key=lambda row: Decimal(row["revenue"]),
            )["category"]
            for year in ["2021", "2022", "2023", "2024", "2025"]
        }
        assert list(leaders.values()) == ["Canada", "Canada", "Canada", "Brazil", "Canada"]
        return {"leaders": leaders}
    if kind == "waterfall":
        values = [Decimal(row["change"]) for row in rows if row["change"] is not None]
        assert min(values) < 0 < max(values) and rows[-1]["movement"] == "total"
        return {"absolute": str(values[0]), "closing": str(sum(values))}
    if kind == "anomaly":
        values = [Decimal(row["revenue"]) for row in rows]
        middle = median(values)
        mad = median(abs(value - middle) for value in values)
        flags = [
            row["period"]
            for row, value in zip(rows, values, strict=True)
            if Decimal("0.6745") * abs(value - middle) > Decimal("3.5") * mad
        ]
        assert middle == mad == Decimal("2.475")
        assert flags == ["2025-02-02", "2025-02-03", "2025-02-04", "2025-02-07", "2025-02-08"]
        return {"median": str(middle), "mad": str(mad), "flaggedDays": flags}
    if kind == "candlestick":
        assert all(
            Decimal(row["low"])
            <= min(Decimal(row["open"]), Decimal(row["close"]))
            <= max(Decimal(row["open"]), Decimal(row["close"]))
            <= Decimal(row["high"])
            for row in rows
        )
        assert any(Decimal(row["open"]) < Decimal(row["close"]) for row in rows)
        assert any(Decimal(row["open"]) > Decimal(row["close"]) for row in rows)
        return {"first": rows[0], "last": rows[-1]}
    if kind == "number":
        assert (rows[0]["revenue"], rows[0]["invoices"], rows[0]["buyers"]) == ("2328.60", 412, 59)
        return rows[0]
    return {}


def make_case(kind, question, sql, rows, oracle):
    axis, measures, display = CASES[kind]
    columns = []
    for name in rows[0]:
        label, unit = LABELS[name]
        if kind == "heatmap":
            label = {"period": "Tháng", "category": "Thứ trong tuần"}.get(name, label)
        if name in NUMERIC_FIELDS:
            data_type = "DECIMAL"
            semantic = "METRIC"
        elif name == "period" and kind != "heatmap":
            data_type = "DATE"
            semantic = "TIME"
        else:
            data_type = "STRING"
            semantic = "DIMENSION"
        column = {"name": name, "label": label, "dataType": data_type, "semanticRole": semantic}
        if unit:
            column["unit"] = unit
        columns.append(column)
    chart = {
        "type": kind,
        "title": question,
        "series": [{"column": field, "label": LABELS[field][0]} for field in measures],
        **display,
    }
    if axis:
        chart["x"] = axis
    formatted = [
        {
            name: str(value) if name in NUMERIC_FIELDS and value is not None else value
            for name, value in row.items()
        }
        for row in rows
    ]
    return {
        "kind": kind,
        "question": question,
        "sql": sql,
        "chart": chart,
        "oracle": oracle,
        "result": {
            "columns": columns,
            "rows": formatted,
            "page": 1,
            "pageSize": min(100, len(rows)),
            "returnedRowCount": len(rows),
            "truncated": False,
        },
    }


def rejection_cases(fixtures):
    malformed = {
        "column": ("first", "category", "Wholesale"),
        "line": ("first", "period", "2025-02-30"),
        "pie": ("first", "revenue", "-12"),
        "donut": ("all", "revenue", "0"),
        "area": ("unit", "canada", "count"),
        "number": ("duplicate", None, None),
        "grouped-bar": ("duplicate", None, None),
        "stacked-bar": ("duplicate", None, None),
        "scatter": ("all", "duration", None),
        "histogram": ("truncated", None, None),
        "heatmap": ("duplicate", None, None),
        "bubble": ("first", "tracks", "-7"),
        "combo": ("duplicate", None, None),
        "treemap": ("duplicate", None, None),
        "waterfall": ("first", "stage_order", "2"),
        "pareto": ("first", "revenue", "-5"),
        "box": ("first", "category", "Insufficient sample"),
        "funnel": ("first", "buyers", "570"),
        "bump": ("remove", None, None),
        "candlestick": ("first", "low", "129"),
        "anomaly": ("remove", None, None),
        "calendar": ("duplicate", None, None),
    }
    cases = []
    for fixture in fixtures:
        case = deepcopy(fixture)
        kind = fixture["kind"]
        action, column, value = malformed[kind]
        result = case["result"]
        rows = result["rows"]
        if action == "first":
            rows[0][column] = value
        elif action == "all":
            for row in rows:
                row[column] = value
        elif action == "unit":
            next(item for item in result["columns"] if item["name"] == column)["unit"] = value
        elif action == "duplicate":
            rows.append(dict(rows[0]))
        elif action == "remove":
            del rows[1]
        else:
            result["truncated"] = True
        result["returnedRowCount"] = len(rows)
        case["name"] = "reject-" + kind
        cases.append(case)
    return cases


def make_multiseries(args):
    source = EVIDENCE / "multiseries-qa.sql"
    specs = {
        "annual-24": ("line", "invoice_year", ["total_sales"], "country", 24, 1),
        "annual-top-seven": ("grouped-bar", "invoice_year", ["total_sales"], "country", 7, 1),
        "monthly-sales-and-count": (
            "line",
            "invoice_month",
            ["total_sales", "invoice_count"],
            None,
            2,
            2,
        ),
    }
    labels = {
        "total_sales": ("Tổng hóa đơn", "USD"),
        "invoice_count": ("Số hóa đơn", "hóa đơn"),
        "invoice_year": ("Năm", None),
        "invoice_month": ("Tháng", None),
        "country": ("Quốc gia", None),
    }
    cases = []
    for key, question, body in re.findall(
        r"^-- \d\d ([a-z0-9-]+)\n-- ([^\n]+)\n(.*?)(?=^-- \d\d |\Z)",
        source.read_text(encoding="utf-8"),
        flags=re.MULTILINE | re.DOTALL,
    ):
        sql = body.strip().removesuffix(";")
        rows = sql_rows(sql, args)
        kind, axis, measures, group, expected, axes = specs[key]
        if group and len({row[group] for row in rows}) != expected:
            raise ValueError(f"{key} does not have {expected} groups")
        cases.append(
            make_multi_case(
                key, question, sql, rows, kind, axis, measures, group, expected, axes, labels
            )
        )

    sensors = {
        f"{metric}_{i}": (f"{name} · cảm biến {i:02}", unit)
        for metric, name, unit in [
            ("temp", "Nhiệt độ", "°C"),
            ("flow", "Lưu lượng", "L/min"),
            ("pressure", "Áp suất", "bar"),
        ]
        for i in range(1, 9)
    }
    rows = []
    for point in range(1, 13):
        row = {"period": f"2025-07-{point:02}"}
        for index, field in enumerate(sensors):
            base, factor = [(22, 0.1), (80, 0.6), (2, 0.01)][index // 8]
            row[field] = (
                f"{base + (index % 8) * factor + ((point * (index % 8 + 1)) % 23) * factor:.2f}"
            )
        rows.append(row)
    cases.append(
        make_multi_case(
            "telemetry-24",
            "Đối chứng 24 chuỗi cảm biến, ba trục đơn vị",
            None,
            rows,
            "line",
            "period",
            list(sensors),
            None,
            24,
            3,
            {"period": ("Ngày", None), **sensors},
        )
    )
    return cases


def make_multi_case(name, question, sql, rows, kind, axis, measures, group, expected, axes, labels):
    columns = []
    for field in rows[0]:
        label, unit = labels[field]
        data_type = "DATE" if field == axis else ("DECIMAL" if unit else "STRING")
        semantic = "TIME" if field == axis else ("METRIC" if unit else "DIMENSION")
        column = {"name": field, "label": label, "dataType": data_type, "semanticRole": semantic}
        if unit:
            column["unit"] = unit
        columns.append(column)
    rows = [
        {
            field: str(value) if field in measures and value is not None else value
            for field, value in row.items()
        }
        for row in rows
    ]
    chart = {
        "type": kind,
        "title": question,
        "x": axis,
        "series": [{"column": field, "label": labels[field][0]} for field in measures],
    }
    if group:
        chart["group"] = group
    return {
        "name": name,
        "kind": kind,
        "question": question,
        "sql": sql,
        "chart": chart,
        "oracle": {"series": expected, "axes": axes},
        "result": {
            "columns": columns,
            "rows": rows,
            "page": 1,
            "pageSize": min(100, len(rows)),
            "returnedRowCount": len(rows),
            "truncated": False,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--container", required=True)
    parser.add_argument("--database", default="nla_chinook")
    parser.add_argument("--aapl-csv", type=Path)
    parser.add_argument("--multiseries", action="store_true")
    parser.add_argument("--rejects", action="store_true")
    parser.add_argument("--weather", action="store_true")
    parser.add_argument("--weather-csv", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    source = load_sql()
    sql_cases = []
    fixtures = []
    for kind in CASES:
        question, sql = source[kind]
        prefix = stock_table(args.aapl_csv) if kind == "candlestick" else ""
        rows = sql_rows(sql, args, prefix)
        oracle = verify_sql(kind, rows)
        sql_cases.append(make_case(kind, question, prefix + sql, rows, oracle))
        fixtures.append(make_case(kind, f"Đối chứng biểu đồ {kind}", None, FIXTURES[kind], {}))
        print(f"{kind}: {len(rows)} SQL rows, {len(FIXTURES[kind])} fixture rows")

    args.out.parent.mkdir(exist_ok=True, parents=True)
    catalog = {"sql": sql_cases, "fixtures": fixtures}
    if args.multiseries:
        catalog["multiseries"] = make_multiseries(args)
    if args.weather:
        catalog["weather"] = list(weather_cases(args, sql_rows))
    if args.rejects:
        catalog["rejects"] = rejection_cases(fixtures)
    args.out.write_text(json.dumps(catalog, ensure_ascii=False))


if __name__ == "__main__":
    main()
