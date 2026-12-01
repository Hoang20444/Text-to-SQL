#!/usr/bin/env python3
"""Sprint 6 (T-6.2.2) seeded 6-defect quality dataset, oracle, and 3-engine verifier."""

import argparse
import json
import sys
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from docker_chinook import execute  # noqa: E402
from type_mapping import ENGINES, qualify_table, quote_identifier  # noqa: E402

QUALITY_OBSERVATIONS: list[dict[str, Any]] = [
    {
        "item_id": 1,
        "parent_id": 1,
        "amount": Decimal("10.00"),
        "category": "A",
        "required_value": "x",
    },
    {
        "item_id": 2,
        "parent_id": 1,
        "amount": Decimal("20.00"),
        "category": "B",
        "required_value": "y",
    },
    {
        "item_id": 2,
        "parent_id": 999,
        "amount": Decimal("-1.00"),
        "category": "C",
        "required_value": None,
    },
    {
        "item_id": 3,
        "parent_id": None,
        "amount": Decimal("105.00"),
        "category": "A",
        "required_value": "z",
    },
    {
        "item_id": 4,
        "parent_id": 2,
        "amount": Decimal("50.00"),
        "category": "B",
        "required_value": "p",
    },
    {
        "item_id": 5,
        "parent_id": 3,
        "amount": Decimal("0.00"),
        "category": "A",
        "required_value": "q",
    },
]


def default_quality_rules(table_ref: dict[str, str]) -> list[dict[str, Any]]:
    """Return canonical rules covering all 6 data quality rule types."""
    return [
        {
            "ruleId": "required",
            "name": "Required value present",
            "type": "NOT_NULL",
            "table": table_ref,
            "column": "required_value",
            "enabled": True,
        },
        {
            "ruleId": "identifier",
            "name": "Unique item identifier",
            "type": "UNIQUE",
            "table": table_ref,
            "column": "item_id",
            "enabled": True,
        },
        {
            "ruleId": "amount-range",
            "name": "Amount within 0..100",
            "type": "RANGE",
            "table": table_ref,
            "column": "amount",
            "min": "0",
            "max": "100",
            "enabled": True,
        },
        {
            "ruleId": "category-set",
            "name": "Allowed category codes",
            "type": "ACCEPTED_VALUES",
            "table": table_ref,
            "column": "category",
            "values": ["A", "B"],
            "enabled": True,
        },
        {
            "ruleId": "row-count",
            "name": "Minimum and maximum row count",
            "type": "ROW_COUNT",
            "table": table_ref,
            "min": "6",
            "max": "6",
            "enabled": True,
        },
        {
            "ruleId": "parent-reference",
            "name": "Parent item referential integrity",
            "type": "REFERENCE",
            "table": table_ref,
            "column": "parent_id",
            "referenceTable": table_ref,
            "referenceColumn": "item_id",
            "enabled": True,
        },
    ]


def passing_quality_rules(table_ref: dict[str, str]) -> list[dict[str, Any]]:
    """Return adjusted thresholds/columns where all enabled rules PASS on QUALITY_OBSERVATIONS."""
    rules = default_quality_rules(table_ref)
    rules[0]["column"] = "item_id"
    rules[1]["enabled"] = False
    rules[2]["min"] = "-1"
    rules[2]["max"] = "105"
    rules[3]["values"] = ["A", "B", "C"]
    rules[5]["column"] = "item_id"
    return rules


def evaluate_rules_oracle(
    rows: list[dict[str, Any]],
    rules: list[dict[str, Any]],
    ref_rows: list[dict[str, Any]] | None = None,
) -> dict[str, dict[str, str]]:
    """Compute exact independent counts per enabled quality rule."""
    reference_source = rows if ref_rows is None else ref_rows
    results: dict[str, dict[str, str]] = {}
    total_rows = len(rows)
    for rule in rules:
        if not rule.get("enabled", True):
            continue
        kind = rule["type"]
        col = rule.get("column")
        if kind == "NOT_NULL":
            checked = total_rows
            violations = sum(1 for row in rows if row.get(col) is None)
        elif kind == "UNIQUE":
            nonnull = [row[col] for row in rows if row.get(col) is not None]
            checked = len(nonnull)
            violations = checked - len(set(nonnull))
        elif kind == "RANGE":
            nonnull = [Decimal(str(row[col])) for row in rows if row.get(col) is not None]
            checked = len(nonnull)
            minimum = Decimal(rule["min"]) if rule.get("min") is not None else None
            maximum = Decimal(rule["max"]) if rule.get("max") is not None else None
            violations = sum(
                1
                for val in nonnull
                if (minimum is not None and val < minimum)
                or (maximum is not None and val > maximum)
            )
        elif kind == "ACCEPTED_VALUES":
            allowed = set(rule["values"])
            nonnull = [str(row[col]) for row in rows if row.get(col) is not None]
            checked = len(nonnull)
            violations = sum(1 for val in nonnull if val not in allowed)
        elif kind == "ROW_COUNT":
            checked = total_rows
            minimum = int(rule["min"]) if rule.get("min") is not None else None
            maximum = int(rule["max"]) if rule.get("max") is not None else None
            ok = (minimum is None or total_rows >= minimum) and (
                maximum is None or total_rows <= maximum
            )
            violations = 0 if ok else 1
        elif kind == "REFERENCE":
            ref_col = rule["referenceColumn"]
            ref_keys = {row[ref_col] for row in reference_source if row.get(ref_col) is not None}
            nonnull = [row[col] for row in rows if row.get(col) is not None]
            checked = len(nonnull)
            violations = sum(1 for val in nonnull if val not in ref_keys)
        else:
            raise ValueError(f"Unsupported quality rule type: {kind}")

        results[rule["ruleId"]] = {
            "checkedRows": str(checked),
            "violations": str(violations),
            "status": "PASSED" if violations == 0 else "FAILED",
        }
    return results


def reconcile_quality_run(
    run_payload: dict[str, Any], expected_oracle: dict[str, dict[str, str]]
) -> dict[str, Any]:
    """Verify Backend Quality Run envelope matches independent oracle counts exactly."""
    if run_payload.get("consistency") != "PER_CHECK":
        raise AssertionError("Quality run must report consistency='PER_CHECK'")
    checks = {check["ruleId"]: check for check in run_payload.get("checks", [])}
    if set(checks) != set(expected_oracle):
        raise AssertionError(
            f"Rule set mismatch: actual={sorted(checks)} != expected={sorted(expected_oracle)}"
        )
    for rule_id, exp in expected_oracle.items():
        actual = checks[rule_id]
        if (
            actual.get("checkedRows") != exp["checkedRows"]
            or actual.get("violations") != exp["violations"]
            or actual.get("status") != exp["status"]
        ):
            raise AssertionError(f"Check mismatch on {rule_id}: actual={actual} != expected={exp}")
    expected_run_status = (
        "PASSED" if all(v["status"] == "PASSED" for v in expected_oracle.values()) else "FAILED"
    )
    if run_payload.get("status") != expected_run_status:
        raise AssertionError(
            f"Run status mismatch: {run_payload.get('status')} != {expected_run_status}"
        )
    return {"status": "PASS", "checksVerified": len(checks), "runStatus": expected_run_status}


def _independent_sql_checks(engine: str, schema: str, table: str) -> dict[str, tuple[str, str]]:
    """Run independent read-only SQL checks via nla_reader matching docs/contracts/data-quality.md."""
    database = "nla_import" if engine == "MYSQL" else "nla_chinook"
    target = qualify_table(engine, schema, table)
    prefix = "SET NOCOUNT ON; " if engine == "SQL_SERVER" else ""
    suffix = "\nGO\n" if engine == "SQL_SERVER" else ""

    def col(name: str) -> str:
        return f"q.{quote_identifier(engine, name)}"

    def pair(rule_id: str, checked_expr: str, viol_expr: str) -> str:
        if engine == "POSTGRESQL":
            expr = f"'{rule_id}|' || CAST({checked_expr} AS VARCHAR) || '|' || CAST({viol_expr} AS VARCHAR)"
        else:
            expr = f"CONCAT('{rule_id}|', {checked_expr}, '|', {viol_expr})"
        return f"SELECT {expr} FROM {target} q"

    if engine == "POSTGRESQL":
        parent_ref_sql = (
            "SELECT 'parent-reference|' || "
            f"CAST((SELECT COUNT({col('parent_id')}) FROM {target} q) AS VARCHAR) || '|' || "
            f"CAST((SELECT COUNT(*) FROM {target} q WHERE {col('parent_id')} IS NOT NULL "
            f"AND NOT EXISTS (SELECT 1 FROM {target} r WHERE r.{quote_identifier(engine, 'item_id')} = {col('parent_id')})) AS VARCHAR)"
        )
    else:
        parent_ref_sql = (
            "SELECT CONCAT('parent-reference|', "
            f"(SELECT COUNT({col('parent_id')}) FROM {target} q), '|', "
            f"(SELECT COUNT(*) FROM {target} q WHERE {col('parent_id')} IS NOT NULL "
            f"AND NOT EXISTS (SELECT 1 FROM {target} r WHERE r.{quote_identifier(engine, 'item_id')} = {col('parent_id')})))"
        )

    unions = [
        pair(
            "required",
            "COUNT(*)",
            f"COALESCE(SUM(CASE WHEN {col('required_value')} IS NULL THEN 1 ELSE 0 END), 0)",
        ),
        pair(
            "identifier",
            f"COUNT({col('item_id')})",
            f"(COUNT({col('item_id')}) - COUNT(DISTINCT {col('item_id')}))",
        ),
        pair(
            "amount-range",
            f"COUNT({col('amount')})",
            f"COALESCE(SUM(CASE WHEN {col('amount')} < 0 OR {col('amount')} > 100 THEN 1 ELSE 0 END), 0)",
        ),
        pair(
            "category-set",
            f"COUNT({col('category')})",
            f"COALESCE(SUM(CASE WHEN {col('category')} NOT IN ('A', 'B') THEN 1 ELSE 0 END), 0)",
        ),
        pair(
            "row-count",
            "COUNT(*)",
            "CASE WHEN COUNT(*) BETWEEN 6 AND 6 THEN 0 ELSE 1 END",
        ),
        parent_ref_sql,
    ]
    sql = prefix + " UNION ALL ".join(unions) + ";" + suffix
    raw = execute(engine, sql, db=database, reader=True)
    observed: dict[str, tuple[str, str]] = {}
    for line in raw.splitlines():
        parts = line.strip().split("|")
        if len(parts) == 3:
            observed[parts[0]] = (parts[1], parts[2])
    return observed


def verify_live_engine_quality(engine: str) -> dict[str, Any]:
    """Create disposable seeded and empty tables in nla_import and verify 6-rule SQL counts."""
    database = "nla_import" if engine == "MYSQL" else "nla_chinook"
    table = "s6_qual_" + uuid.uuid4().hex[:10]
    empty_table = "s6_qempty_" + uuid.uuid4().hex[:10]
    suffix = "\nGO\n" if engine == "SQL_SERVER" else ""
    str_type = "NVARCHAR(20)" if engine == "SQL_SERVER" else "VARCHAR(20)"
    ddl_cols = (
        f"{quote_identifier(engine, 'item_id')} BIGINT NOT NULL, "
        f"{quote_identifier(engine, 'parent_id')} BIGINT NULL, "
        f"{quote_identifier(engine, 'amount')} DECIMAL(18,2) NOT NULL, "
        f"{quote_identifier(engine, 'category')} {str_type} NOT NULL, "
        f"{quote_identifier(engine, 'required_value')} {str_type} NULL"
    )
    seeded_target = qualify_table(engine, "nla_import", table)
    empty_target = qualify_table(engine, "nla_import", empty_table)
    row_literals = []
    for row in QUALITY_OBSERVATIONS:
        req_lit = "NULL" if row["required_value"] is None else f"'{row['required_value']}'"
        parent_lit = "NULL" if row["parent_id"] is None else str(row["parent_id"])
        row_literals.append(
            f"({row['item_id']}, {parent_lit}, {row['amount']}, '{row['category']}', {req_lit})"
        )
    insert_sql = (
        f"INSERT INTO {seeded_target} "
        f"({quote_identifier(engine, 'item_id')}, {quote_identifier(engine, 'parent_id')}, "
        f"{quote_identifier(engine, 'amount')}, {quote_identifier(engine, 'category')}, "
        f"{quote_identifier(engine, 'required_value')}) VALUES {', '.join(row_literals)};{suffix}"
    )

    try:
        execute(
            engine,
            f"CREATE TABLE {seeded_target} ({ddl_cols});{suffix}",
            db=database,
            importer=True,
        )
        execute(engine, insert_sql, db=database, importer=True)
        execute(
            engine, f"CREATE TABLE {empty_target} ({ddl_cols});{suffix}", db=database, importer=True
        )

        seeded_expected = {
            rule_id: (vals["checkedRows"], vals["violations"])
            for rule_id, vals in evaluate_rules_oracle(
                QUALITY_OBSERVATIONS, default_quality_rules({"schema": "nla_import", "name": table})
            ).items()
        }
        seeded_actual = _independent_sql_checks(engine, "nla_import", table)
        if seeded_actual != seeded_expected:
            raise AssertionError(
                f"{engine}: seeded quality counts mismatch: {seeded_actual} != {seeded_expected}"
            )

        empty_expected = {
            rule_id: (vals["checkedRows"], vals["violations"])
            for rule_id, vals in evaluate_rules_oracle(
                [], default_quality_rules({"schema": "nla_import", "name": empty_table})
            ).items()
        }
        empty_actual = _independent_sql_checks(engine, "nla_import", empty_table)
        if empty_actual != empty_expected:
            raise AssertionError(
                f"{engine}: empty table quality counts mismatch: {empty_actual} != {empty_expected}"
            )
    finally:
        for name in (seeded_target, empty_target):
            execute(engine, f"DROP TABLE IF EXISTS {name};{suffix}", db=database)

    return {"engine": engine, "seeded": "PASS", "empty": "PASS"}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=ENGINES)
    args = parser.parse_args()
    targets = [args.engine] if args.engine else list(ENGINES)
    results = [verify_live_engine_quality(engine) for engine in targets]
    print(json.dumps({"status": "PASS", "engines": results}))


if __name__ == "__main__":
    main()
