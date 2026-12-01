"""Tests for Sprint 5 multi-domain clean/dirty fixtures and post-ingestion reconciliation."""

import json
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parents[1]
FILE_SERVICE_DIR = ROOT / "file-service"
for path in (str(SCRIPTS_DIR), str(FILE_SERVICE_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from readers import InvalidFile, parse  # noqa: E402
from reconcile_ingestion import (  # noqa: E402
    build_sql_import_script,
    ecommerce_dataset,
    export_clean_fixtures,
    export_dirty_fixtures,
    reconcile_records,
    verify_source_integrity,
)
from type_mapping import ENGINES  # noqa: E402


def test_source_integrity_and_reconciliation_checks():
    data = ecommerce_dataset()
    oracle = verify_source_integrity(data)
    assert oracle["orders"]["rowCount"] == 3
    assert oracle["orders"]["nullCounts"]["notes"] == 2
    assert oracle["orders"]["decimalSums"]["total_amount"] == "1073001.0000"
    result = reconcile_records(oracle["orders"], data["orders"])
    assert result["status"] == "PASS"

    broken = [dict(row) for row in data["orders"]]
    broken[0]["total_amount"] = "1.0000"
    with pytest.raises(AssertionError, match="Numeric sum mismatch"):
        reconcile_records(oracle["orders"], broken)


def test_export_clean_13_formats_and_sql_parse_through_file_service(tmp_path):
    clean = export_clean_fixtures(tmp_path)
    formats_found = {entry["format"] for entry in clean["files"]}
    expected_13 = {
        "csv",
        "tsv",
        "txt",
        "json",
        "jsonl",
        "ndjson",
        "xlsx",
        "parquet",
        "feather",
        "arrow",
        "ipc",
        "orc",
        "avro",
    }
    assert expected_13 <= formats_found
    assert {"sql-pg", "sql-mysql", "sql-mssql"} <= formats_found

    oracle = json.loads(Path(clean["oraclePath"]).read_text(encoding="utf-8"))["orders"]
    order_entries = [entry for entry in clean["files"] if entry["table"] == "orders"]
    for entry in order_entries:
        fmt = entry["format"]
        spool = tmp_path / f"spool_{fmt}.ndjson"
        metadata = parse(Path(entry["path"]), fmt, spool)
        assert metadata["rowCount"] == 3
        headers = [col["name"] for col in metadata["columns"]]
        parsed_rows = [
            dict(zip(headers, json.loads(line)["row"]))
            for line in spool.read_text(encoding="utf-8").splitlines()
        ]
        reconciled = reconcile_records(oracle, parsed_rows)
        assert reconciled["status"] == "PASS"

    for engine in ENGINES:
        sql = build_sql_import_script(engine)
        assert "nla_import" in sql
        assert "CREATE TABLE" in sql and "INSERT INTO" in sql


def test_dirty_fixtures_trigger_expected_rejections(tmp_path):
    dirty = export_dirty_fixtures(tmp_path)
    assert len(dirty["cases"]) >= 6
    for case in dirty["cases"]:
        path = Path(case["file"])
        assert path.exists()
        ext = path.suffix.lstrip(".")
        if ext in {"csv", "xlsx"} and "type_conflict" not in path.name:
            with pytest.raises(InvalidFile):
                parse(path, ext, tmp_path / (path.stem + ".ndjson"))
        elif "type_conflict" in path.name:
            meta = parse(path, "csv", tmp_path / (path.stem + ".ndjson"))
            cols = {c["name"]: c["dataType"] for c in meta["columns"]}
            assert cols["quantity"] == "STRING"
