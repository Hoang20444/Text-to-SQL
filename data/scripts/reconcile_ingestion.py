#!/usr/bin/env python3
"""Multi-domain test datasets (clean & dirty) and 3-engine post-ingestion reconciliation."""

import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from docker_chinook import ROOT, execute  # noqa: E402
from type_mapping import ENGINES, file_type_to_ddl, qualify_table, quote_identifier  # noqa: E402

SCHEMA_SPEC = {
    "customers": {
        "primaryKey": ["customer_id"],
        "foreignKeys": [],
        "columns": [
            {"name": "customer_id", "dataType": "BIGINT", "nullable": False},
            {"name": "full_name", "dataType": "STRING", "nullable": False},
            {"name": "city", "dataType": "STRING", "nullable": True},
            {"name": "vip_member", "dataType": "BOOLEAN", "nullable": False},
            {"name": "signup_date", "dataType": "DATE", "nullable": False},
        ],
    },
    "products": {
        "primaryKey": ["product_id"],
        "foreignKeys": [],
        "columns": [
            {"name": "product_id", "dataType": "BIGINT", "nullable": False},
            {"name": "product_name", "dataType": "STRING", "nullable": False},
            {"name": "category", "dataType": "STRING", "nullable": False},
            {"name": "unit_price", "dataType": "DECIMAL", "nullable": False},
            {"name": "in_stock", "dataType": "BOOLEAN", "nullable": False},
        ],
    },
    "orders": {
        "primaryKey": ["order_id"],
        "foreignKeys": [
            {
                "column": "customer_id",
                "referenceTable": "customers",
                "referenceColumn": "customer_id",
            }
        ],
        "columns": [
            {"name": "order_id", "dataType": "BIGINT", "nullable": False},
            {"name": "customer_id", "dataType": "BIGINT", "nullable": False},
            {"name": "order_date", "dataType": "DATE", "nullable": False},
            {"name": "ordered_at", "dataType": "TIMESTAMP", "nullable": False},
            {"name": "total_amount", "dataType": "DECIMAL", "nullable": False},
            {"name": "paid", "dataType": "BOOLEAN", "nullable": False},
            {"name": "notes", "dataType": "STRING", "nullable": True},
        ],
    },
    "order_items": {
        "primaryKey": ["order_item_id"],
        "foreignKeys": [
            {"column": "order_id", "referenceTable": "orders", "referenceColumn": "order_id"},
            {"column": "product_id", "referenceTable": "products", "referenceColumn": "product_id"},
        ],
        "columns": [
            {"name": "order_item_id", "dataType": "BIGINT", "nullable": False},
            {"name": "order_id", "dataType": "BIGINT", "nullable": False},
            {"name": "product_id", "dataType": "BIGINT", "nullable": False},
            {"name": "quantity", "dataType": "BIGINT", "nullable": False},
            {"name": "discount_pct", "dataType": "DECIMAL", "nullable": True},
            {"name": "line_total", "dataType": "DECIMAL", "nullable": False},
        ],
    },
}


def ecommerce_dataset() -> dict[str, list[dict[str, Any]]]:
    """Return a deterministic multi-table e-commerce dataset with Unicode, NULLs, and Decimals."""
    return {
        "customers": [
            {
                "customer_id": 1001,
                "full_name": "Nguyễn Minh Anh",
                "city": "Hà Nội",
                "vip_member": True,
                "signup_date": "2026-01-15",
            },
            {
                "customer_id": 1002,
                "full_name": "Trần Quốc Bảo",
                "city": None,
                "vip_member": False,
                "signup_date": "2026-02-20",
            },
            {
                "customer_id": 1003,
                "full_name": "Claire O'Brien",
                "city": "Đà Nẵng",
                "vip_member": True,
                "signup_date": "2026-03-05",
            },
        ],
        "products": [
            {
                "product_id": 501,
                "product_name": "Cà phê Robusta Đắk Lắk",
                "category": "Beverage",
                "unit_price": "185000.5000",
                "in_stock": True,
            },
            {
                "product_id": 502,
                "product_name": "Ấm pha trà gốm Bát Tràng",
                "category": "Kitchen",
                "unit_price": "420000.2500",
                "in_stock": True,
            },
            {
                "product_id": 503,
                "product_name": "Túi vải tái chế O'Brien",
                "category": "Accessory",
                "unit_price": "49000.0000",
                "in_stock": False,
            },
        ],
        "orders": [
            {
                "order_id": 9007199254740993,
                "customer_id": 1001,
                "order_date": "2026-10-20",
                "ordered_at": "2026-10-20T08:15:30",
                "total_amount": "555000.7500",
                "paid": True,
                "notes": "Giao giờ hành chính",
            },
            {
                "order_id": 9007199254740994,
                "customer_id": 1002,
                "order_date": "2026-10-21",
                "ordered_at": "2026-10-21T14:00:00",
                "total_amount": "420000.2500",
                "paid": True,
                "notes": None,
            },
            {
                "order_id": 9007199254740995,
                "customer_id": 1003,
                "order_date": "2026-10-22",
                "ordered_at": "2026-10-22T09:45:10",
                "total_amount": "98000.0000",
                "paid": False,
                "notes": None,
            },
        ],
        "order_items": [
            {
                "order_item_id": 1,
                "order_id": 9007199254740993,
                "product_id": 501,
                "quantity": 3,
                "discount_pct": "0.1000",
                "line_total": "555000.7500",
            },
            {
                "order_item_id": 2,
                "order_id": 9007199254740994,
                "product_id": 502,
                "quantity": 1,
                "discount_pct": None,
                "line_total": "420000.2500",
            },
            {
                "order_item_id": 3,
                "order_id": 9007199254740995,
                "product_id": 503,
                "quantity": 2,
                "discount_pct": "0.0000",
                "line_total": "98000.0000",
            },
        ],
    }


def _table_oracle(spec: dict[str, Any], rows: list[dict[str, Any]]) -> dict[str, Any]:
    null_counts: dict[str, int] = {}
    decimal_sums: dict[str, str] = {}
    boolean_true_counts: dict[str, int] = {}
    for col in spec["columns"]:
        name = col["name"]
        dtype = col["dataType"]
        null_counts[name] = sum(1 for r in rows if r.get(name) is None or r.get(name) == "")
        if dtype in {"BIGINT", "DECIMAL"}:
            total = sum(
                (Decimal(str(r[name])) for r in rows if r.get(name) not in (None, "")),
                Decimal("0"),
            )
            decimal_sums[name] = format(total, "f")
        if dtype == "BOOLEAN":
            boolean_true_counts[name] = sum(
                1 for r in rows if r.get(name) in {True, "true", "True", "1", 1}
            )
    return {
        "rowCount": len(rows),
        "columns": spec["columns"],
        "nullCounts": null_counts,
        "decimalSums": decimal_sums,
        "booleanTrueCounts": boolean_true_counts,
    }


def verify_source_integrity(
    dataset: dict[str, list[dict[str, Any]]] | None = None,
) -> dict[str, dict[str, Any]]:
    """Validate PK uniqueness, FK closure, and build exact Decimal oracle per table."""
    data = dataset if dataset is not None else ecommerce_dataset()
    oracle: dict[str, dict[str, Any]] = {}
    for table_name, spec in SCHEMA_SPEC.items():
        rows = data[table_name]
        pk_cols = spec["primaryKey"]
        seen_pks = set()
        for row in rows:
            pk = tuple(row[col] for col in pk_cols)
            if any(v is None for v in pk):
                raise ValueError(f"{table_name}: NULL primary key encountered")
            if pk in seen_pks:
                raise ValueError(f"{table_name}: duplicate primary key {pk}")
            seen_pks.add(pk)
        for fk in spec["foreignKeys"]:
            ref_rows = data[fk["referenceTable"]]
            valid_targets = {r[fk["referenceColumn"]] for r in ref_rows}
            for row in rows:
                val = row.get(fk["column"])
                if val is not None and val not in valid_targets:
                    raise ValueError(
                        f"{table_name}.{fk['column']} orphan foreign key {val!r} "
                        f"not in {fk['referenceTable']}.{fk['referenceColumn']}"
                    )
        oracle[table_name] = _table_oracle(spec, rows)
    return oracle


def reconcile_records(
    expected_oracle: dict[str, Any], actual_rows: list[dict[str, Any]]
) -> dict[str, Any]:
    """Reconcile actual extracted/persisted rows against an expected table oracle."""
    if len(actual_rows) != expected_oracle["rowCount"]:
        raise AssertionError(
            f"Row count mismatch: actual={len(actual_rows)} != expected={expected_oracle['rowCount']}"
        )
    spec = {"columns": expected_oracle["columns"]}
    actual_oracle = _table_oracle(spec, actual_rows)
    if actual_oracle["nullCounts"] != expected_oracle["nullCounts"]:
        raise AssertionError(
            f"Null count mismatch: actual={actual_oracle['nullCounts']} != expected={expected_oracle['nullCounts']}"
        )
    for col, expected_sum in expected_oracle["decimalSums"].items():
        actual_sum = Decimal(actual_oracle["decimalSums"][col])
        if actual_sum != Decimal(expected_sum):
            raise AssertionError(
                f"Numeric sum mismatch on {col}: actual={actual_sum} != expected={expected_sum}"
            )
    if actual_oracle["booleanTrueCounts"] != expected_oracle["booleanTrueCounts"]:
        raise AssertionError(
            f"Boolean true count mismatch: actual={actual_oracle['booleanTrueCounts']} "
            f"!= expected={expected_oracle['booleanTrueCounts']}"
        )
    return {
        "status": "PASS",
        "rowCount": len(actual_rows),
        "nullCounts": actual_oracle["nullCounts"],
        "decimalSums": actual_oracle["decimalSums"],
    }


def _sql_literal(engine: str, value: Any, dtype: str) -> str:
    if value is None:
        return "NULL"
    if dtype == "BOOLEAN":
        truthy = value in {True, "true", "True", "1", 1}
        if engine == "SQL_SERVER":
            return "1" if truthy else "0"
        return "TRUE" if truthy else "FALSE"
    if dtype in {"BIGINT", "DECIMAL"}:
        return str(value)
    text = str(value).replace("T", " ") if dtype == "TIMESTAMP" else str(value)
    escaped = text.replace("'", "''")
    if engine == "MYSQL":
        escaped = escaped.replace("\\", "\\\\")
    return ("N" if engine == "SQL_SERVER" else "") + f"'{escaped}'"


def build_sql_import_script(engine: str, table_prefix: str = "ecom_") -> str:
    """Build deterministic multi-table CREATE TABLE + INSERT script in nla_import."""
    data = ecommerce_dataset()
    statements: list[str] = []
    for table_name, spec in SCHEMA_SPEC.items():
        target = qualify_table(engine, "nla_import", table_prefix + table_name)
        col_defs = []
        for col in spec["columns"]:
            ddl_type = file_type_to_ddl(col["dataType"], engine)
            if col["dataType"] == "STRING" and engine != "SQL_SERVER":
                ddl_type = "VARCHAR(255)"
            elif col["dataType"] == "STRING" and engine == "SQL_SERVER":
                ddl_type = "NVARCHAR(255)"
            nullability = " NOT NULL" if not col["nullable"] else " NULL"
            col_defs.append(f"{quote_identifier(engine, col['name'])} {ddl_type}{nullability}")
        pk = ", ".join(quote_identifier(engine, c) for c in spec["primaryKey"])
        col_defs.append(f"PRIMARY KEY ({pk})")
        statements.append(f"CREATE TABLE {target} ({', '.join(col_defs)});")
        col_names = ", ".join(quote_identifier(engine, c["name"]) for c in spec["columns"])
        value_rows = [
            "("
            + ", ".join(
                _sql_literal(engine, row[c["name"]], c["dataType"]) for c in spec["columns"]
            )
            + ")"
            for row in data[table_name]
        ]
        statements.append(f"INSERT INTO {target} ({col_names}) VALUES {', '.join(value_rows)};")
    return "\n".join(statements) + "\n"


def export_clean_fixtures(output_dir: Path) -> dict[str, Any]:
    """Write clean multi-domain fixtures (all 13 formats for orders + 4 CSVs + 3 SQL dialects)."""
    import fastavro
    import pyarrow as pa
    import pyarrow.feather as feather
    import pyarrow.orc as orc
    import pyarrow.parquet as pq
    from openpyxl import Workbook

    clean_dir = output_dir / "clean"
    clean_dir.mkdir(parents=True, exist_ok=True)
    data = ecommerce_dataset()
    oracle = verify_source_integrity(data)
    files: list[dict[str, Any]] = []

    def record_file(path: Path, domain_table: str, fmt: str) -> None:
        files.append(
            {
                "path": str(path),
                "table": domain_table,
                "format": fmt,
                "bytes": path.stat().st_size,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            }
        )

    for table_name, rows in data.items():
        headers = list(rows[0].keys())
        csv_path = clean_dir / f"{table_name}.csv"
        with csv_path.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=headers)
            writer.writeheader()
            writer.writerows({k: ("" if v is None else v) for k, v in row.items()} for row in rows)
        record_file(csv_path, table_name, "csv")

    orders = data["orders"]
    order_headers = list(orders[0].keys())
    for fmt, delim in (("tsv", "\t"), ("txt", ";")):
        path = clean_dir / f"orders.{fmt}"
        with path.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=order_headers, delimiter=delim)
            writer.writeheader()
            writer.writerows(
                {k: ("" if v is None else v) for k, v in row.items()} for row in orders
            )
        record_file(path, "orders", fmt)

    json_path = clean_dir / "orders.json"
    json_path.write_text(json.dumps(orders, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    record_file(json_path, "orders", "json")

    for fmt in ("jsonl", "ndjson"):
        path = clean_dir / f"orders.{fmt}"
        path.write_text(
            "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in orders),
            encoding="utf-8",
        )
        record_file(path, "orders", fmt)

    wb = Workbook()
    ws = wb.active
    ws.title = "Orders"
    ws.append(order_headers)
    for row in orders:
        ws.append([row[h] for h in order_headers])
    xlsx_path = clean_dir / "orders.xlsx"
    wb.save(xlsx_path)
    record_file(xlsx_path, "orders", "xlsx")

    arrow_table = pa.table(
        {
            "order_id": pa.array([int(r["order_id"]) for r in orders], type=pa.int64()),
            "customer_id": pa.array([int(r["customer_id"]) for r in orders], type=pa.int64()),
            "order_date": pa.array(
                [dt.date.fromisoformat(r["order_date"]) for r in orders], type=pa.date32()
            ),
            "ordered_at": pa.array(
                [dt.datetime.fromisoformat(r["ordered_at"]) for r in orders],
                type=pa.timestamp("us"),
            ),
            "total_amount": pa.array(
                [Decimal(r["total_amount"]) for r in orders], type=pa.decimal128(18, 4)
            ),
            "paid": pa.array([bool(r["paid"]) for r in orders], type=pa.bool_()),
            "notes": pa.array([r["notes"] for r in orders], type=pa.string()),
        }
    )
    for fmt in ("parquet", "feather", "arrow", "ipc", "orc"):
        path = clean_dir / f"orders.{fmt}"
        if fmt == "parquet":
            pq.write_table(arrow_table, path)
        elif fmt == "feather":
            feather.write_feather(arrow_table, path)
        elif fmt == "orc":
            # Arrow's C++ ORC writer requires IANA tzdata for timestamp columns on Windows;
            # storing ISO-8601 strings keeps cross-platform ORC exports portable and still infers TIMESTAMP.
            orc_table = arrow_table.set_column(
                arrow_table.schema.get_field_index("ordered_at"),
                "ordered_at",
                pa.array([r["ordered_at"] for r in orders], type=pa.string()),
            )
            orc.write_table(orc_table, path)
        else:
            with (
                pa.OSFile(str(path), "wb") as sink,
                pa.ipc.new_file(sink, arrow_table.schema) as writer,
            ):
                writer.write_table(arrow_table)
        record_file(path, "orders", fmt)

    avro_path = clean_dir / "orders.avro"
    avro_schema = {
        "type": "record",
        "name": "EcommerceOrder",
        "fields": [
            {"name": "order_id", "type": "long"},
            {"name": "customer_id", "type": "long"},
            {"name": "order_date", "type": "string"},
            {"name": "ordered_at", "type": "string"},
            {"name": "total_amount", "type": "string"},
            {"name": "paid", "type": "boolean"},
            {"name": "notes", "type": ["null", "string"]},
        ],
    }
    with avro_path.open("wb") as out:
        fastavro.writer(out, avro_schema, orders)
    record_file(avro_path, "orders", "avro")

    for engine, suffix in (("POSTGRESQL", "pg"), ("MYSQL", "mysql"), ("SQL_SERVER", "mssql")):
        sql_path = clean_dir / f"ecommerce-{suffix}.sql"
        sql_path.write_text(build_sql_import_script(engine), encoding="utf-8")
        record_file(sql_path, "ecommerce_all", f"sql-{suffix}")

    oracle_path = clean_dir / "oracle.json"
    oracle_path.write_text(
        json.dumps(oracle, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    manifest = {"domain": "ecommerce", "oraclePath": str(oracle_path), "files": files}
    (clean_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return manifest


def export_dirty_fixtures(output_dir: Path) -> dict[str, Any]:
    """Write negative/dirty fixtures verifying validation, encoding, and privilege rejections."""
    from openpyxl import Workbook

    dirty_dir = output_dir / "dirty"
    dirty_dir.mkdir(parents=True, exist_ok=True)
    cases: list[dict[str, str]] = []

    dup_path = dirty_dir / "dirty_duplicate_headers.csv"
    dup_path.write_bytes(b"order_id,order_id\n1,2\n")
    cases.append({"file": str(dup_path), "expectedFailure": "Duplicate source headers"})

    jagged_path = dirty_dir / "dirty_jagged_rows.csv"
    jagged_path.write_bytes(b"order_id,amount\n1,10.50\n2,20.00,EXTRA\n")
    cases.append({"file": str(jagged_path), "expectedFailure": "Invalid row width"})

    utf8_path = dirty_dir / "dirty_invalid_utf8.csv"
    utf8_path.write_bytes(b"id,name\n1,\xff\xfe\n")
    cases.append({"file": str(utf8_path), "expectedFailure": "Invalid UTF-8/UTF-16 encoding"})

    conflict_path = dirty_dir / "dirty_type_conflict.csv"
    conflict_path.write_text("order_id,quantity\n1,5\n2,invalid_number\n", encoding="utf-8")
    cases.append(
        {
            "file": str(conflict_path),
            "expectedFailure": "Mixed numeric/text infers STRING; BIGINT mapping fails",
        }
    )

    formula_path = dirty_dir / "dirty_formula.xlsx"
    wb = Workbook()
    wb.active.append(["order_id", "amount"])
    wb.active.append([1, "=1+2"])
    buf = io.BytesIO()
    wb.save(buf)
    formula_path.write_bytes(buf.getvalue())
    cases.append({"file": str(formula_path), "expectedFailure": "Formula cell rejected"})

    sql_path = dirty_dir / "dirty_destructive.sql"
    sql_path.write_text(
        "DROP TABLE nla_import.orders;\nGRANT ALL PRIVILEGES ON SCHEMA public TO PUBLIC;\n",
        encoding="utf-8",
    )
    cases.append({"file": str(sql_path), "expectedFailure": "Destructive SQL rejected"})

    manifest = {"cases": cases}
    (dirty_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return manifest


def reconcile_live_table(
    engine: str,
    schema: str,
    table: str,
    expected_oracle: dict[str, Any],
) -> dict[str, Any]:
    """Query live Docker DB (POSTGRESQL/MYSQL/SQL_SERVER) with reader role and verify parity."""
    database = schema if engine == "MYSQL" else "nla_chinook"
    target = qualify_table(engine, schema, table)
    prefix = "SET NOCOUNT ON; " if engine == "SQL_SERVER" else ""
    suffix = "\nGO\n" if engine == "SQL_SERVER" else ""
    actual_count = int(
        execute(engine, f"{prefix}SELECT COUNT(*) FROM {target};{suffix}", db=database, reader=True)
    )
    if actual_count != expected_oracle["rowCount"]:
        raise AssertionError(
            f"{engine}: live count mismatch on {table}: {actual_count} != {expected_oracle['rowCount']}"
        )
    actual_nulls: dict[str, int] = {}
    actual_sums: dict[str, str] = {}
    for col in expected_oracle["columns"]:
        col_name = col["name"]
        quoted_col = quote_identifier(engine, col_name)
        null_sql = (
            f"{prefix}SELECT COALESCE(SUM(CASE WHEN {quoted_col} IS NULL "
            + (
                f"OR {quoted_col} = '' "
                if col["dataType"] == "STRING" and engine != "SQL_SERVER"
                else (
                    f"OR CAST({quoted_col} AS NVARCHAR(MAX)) = N'' "
                    if col["dataType"] == "STRING"
                    else ""
                )
            )
            + f"THEN 1 ELSE 0 END), 0) FROM {target};{suffix}"
        )
        null_count = int(execute(engine, null_sql, db=database, reader=True))
        actual_nulls[col_name] = null_count
        if null_count != expected_oracle["nullCounts"][col_name]:
            raise AssertionError(
                f"{engine}: NULL count mismatch on {table}.{col_name}: "
                f"{null_count} != {expected_oracle['nullCounts'][col_name]}"
            )
        if col["name"] in expected_oracle["decimalSums"]:
            sum_sql = f"{prefix}SELECT COALESCE(SUM({quoted_col}), 0) FROM {target};{suffix}"
            actual_sum = Decimal(execute(engine, sum_sql, db=database, reader=True))
            expected_sum = Decimal(expected_oracle["decimalSums"][col_name])
            actual_sums[col_name] = format(actual_sum, "f")
            if actual_sum != expected_sum:
                raise AssertionError(
                    f"{engine}: sum mismatch on {table}.{col_name}: {actual_sum} != {expected_sum}"
                )
    return {
        "engine": engine,
        "table": f"{schema}.{table}",
        "rowCount": actual_count,
        "nullCounts": actual_nulls,
        "decimalSums": actual_sums,
        "status": "PASS",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    prep = subparsers.add_parser("prepare-fixtures")
    prep.add_argument("--output-dir", type=Path, default=ROOT / ".local" / "sprint5-fixtures")
    check = subparsers.add_parser("reconcile-table")
    check.add_argument("--engine", required=True, choices=ENGINES)
    check.add_argument("--schema", default="nla_import")
    check.add_argument("--table", required=True)
    check.add_argument("--domain-table", required=True, choices=list(SCHEMA_SPEC))
    args = parser.parse_args()
    if args.command == "prepare-fixtures":
        oracle = verify_source_integrity()
        clean = export_clean_fixtures(args.output_dir)
        dirty = export_dirty_fixtures(args.output_dir)
        print(
            json.dumps(
                {
                    "status": "PREPARED",
                    "cleanFiles": len(clean["files"]),
                    "dirtyCases": len(dirty["cases"]),
                    "tables": list(oracle),
                    "outputDir": str(args.output_dir),
                }
            )
        )
        return
    oracle = verify_source_integrity()[args.domain_table]
    print(json.dumps(reconcile_live_table(args.engine, args.schema, args.table, oracle)))


if __name__ == "__main__":
    main()
