"""Build SQL-backed chart cases using Vega's pinned Seattle observations."""

import csv
import hashlib
import io
from datetime import date
from decimal import Decimal
from urllib.request import urlopen

VEGA_REVISION = "192178cf90a83fedccbab80c1f067c29cac6a697"
SHA256 = "0845078a290b48e3149ab8639966824110a251db4e06fc144c06ebb534af23be"

CASES = {
    "calendar": (
        "seattle-calendar",
        "Nhiệt độ thấp nhất mỗi ngày tại Seattle năm 2012",
        "observed_on",
        "temp_min_c",
        None,
        "SELECT observed_on, temp_min_c FROM observations "
        "WHERE observed_on >= DATE '2012-01-01' AND observed_on < DATE '2013-01-01' "
        "ORDER BY observed_on",
    ),
    "heatmap": (
        "seattle-heatmap",
        "Nhiệt độ tối đa theo tháng và thứ trong tuần tại Seattle năm 2012",
        "month_number",
        "temp_max_c",
        "iso_weekday",
        "SELECT EXTRACT(MONTH FROM observed_on)::int AS month_number, "
        "EXTRACT(ISODOW FROM observed_on)::int AS iso_weekday, MAX(temp_max_c) AS temp_max_c "
        "FROM observations WHERE observed_on >= DATE '2012-01-01' "
        "AND observed_on < DATE '2013-01-01' GROUP BY 1, 2 ORDER BY 1, 2",
    ),
    "box": (
        "seattle-grouped-box",
        "Phân phối nhiệt độ mùa hè theo năm và trạng thái có mưa tại Seattle",
        "observed_year",
        "temp_max_c",
        "precipitation_group",
        "SELECT EXTRACT(YEAR FROM observed_on)::text AS observed_year, "
        "CASE WHEN precipitation_mm > 0 THEN 'Có mưa' ELSE 'Khô' END AS precipitation_group, "
        "temp_max_c FROM observations WHERE EXTRACT(MONTH FROM observed_on) BETWEEN 6 AND 8 "
        "ORDER BY observed_on",
    ),
}

FIELDS = {
    "observed_on": ("Ngày quan sát", "DATE", "TIME"),
    "temp_min_c": ("Nhiệt độ thấp nhất", "DECIMAL", "METRIC"),
    "temp_max_c": ("Nhiệt độ cao nhất", "DECIMAL", "METRIC"),
    "month_number": ("Tháng", "INTEGER", "DIMENSION"),
    "iso_weekday": ("Thứ trong tuần (ISO)", "INTEGER", "DIMENSION"),
    "observed_year": ("Năm", "STRING", "DIMENSION"),
    "precipitation_group": ("Có lượng mưa", "STRING", "DIMENSION"),
}


def weather_cases(args, sql_rows):
    if args.weather_csv:
        content = args.weather_csv.read_bytes()
    else:
        with urlopen(
            f"https://raw.githubusercontent.com/vega/vega-datasets/{VEGA_REVISION}/data/seattle-weather.csv",
            timeout=30,
        ) as source:
            content = source.read()
    if hashlib.sha256(content).hexdigest() != SHA256:
        raise ValueError("Unexpected SHA-256 for the pinned weather data.")
    dates = csv.DictReader(io.StringIO(content.decode()))
    observations = []
    for row in dates:
        day = date.fromisoformat(row["date"])
        values = [Decimal(row[name]) for name in ("temp_min", "temp_max", "precipitation")]
        if not all(value.is_finite() for value in values):
            raise ValueError("Non-finite weather observation")
        observations.append(f"(DATE '{day}', " + ", ".join(format(x, "f") for x in values) + ")")
    prefix = (
        "WITH observations(observed_on, temp_min_c, temp_max_c, precipitation_mm) AS (VALUES\n"
        + ",\n".join(observations)
        + ")\n"
    )

    for kind, (name, question, axis, metric, group, sql) in CASES.items():
        rows = sql_rows(sql, args, prefix)
        columns = []
        for column in rows[0]:
            label, data_type, role = FIELDS[column]
            field = {"name": column, "label": label, "dataType": data_type, "semanticRole": role}
            if role == "METRIC":
                field["unit"] = "°C"
            columns.append(field)
        for row in rows:
            row[metric] = str(row[metric])
        chart = {
            "type": kind,
            "title": question,
            "x": axis,
            "series": [{"column": metric, "label": FIELDS[metric][0]}],
        }
        if group:
            chart["group"] = group
        assert len(rows) == {"calendar": 366, "heatmap": 84, "box": 368}[kind]
        if kind == "calendar":
            leap = next(row for row in rows if row[axis] == "2012-02-29")
            assert Decimal(leap[metric]) == Decimal("1.1")
        yield {
            "name": name,
            "kind": kind,
            "question": question,
            "sql": sql,
            "chart": chart,
            "oracle": {"rowCount": len(rows), "axis": axis, "value": metric},
            "result": {
                "columns": columns,
                "rows": rows,
                "page": 1,
                "pageSize": min(100, len(rows)),
                "returnedRowCount": len(rows),
                "truncated": False,
            },
        }
