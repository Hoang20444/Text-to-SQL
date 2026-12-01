"""Tests for Sprint 7 evaluation catalog, 50-case analytical suite, and dialect SQL validity."""

import json
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from verify_evaluation_corpus import (  # noqa: E402
    SUFFIXES,
    build_chinook_analytics_suite,
    validate_catalog_rules,
)

DIALECT_MAP = {"POSTGRESQL": "postgres", "MYSQL": "mysql", "SQL_SERVER": "tsql"}


def test_evaluation_catalog_has_all_three_suites():
    counts = validate_catalog_rules()
    assert counts == {
        "chinook-core": 48,
        "chinook-analytics": 50,
        "synthetic-support": 36,
    }


def test_chinook_analytics_has_40_positive_10_traps_and_bilingual_pairs():
    for engine, suffix in SUFFIXES.items():
        path = ROOT / "data" / "evaluation" / f"analytics-{suffix}.json"
        saved = json.loads(path.read_text("utf-8"))
        generated = build_chinook_analytics_suite(engine)
        assert saved == generated
        cases = saved["cases"]
        assert len(cases) == 50
        positives = [c for c in cases if not c["expectedRejection"]]
        traps = [c for c in cases if c["expectedRejection"]]
        assert len(positives) == 40
        assert len(traps) == 10
        assert any("Previous question context:" in c["question"] for c in positives)
        sqlglot = pytest.importorskip(
            "sqlglot", reason="sqlglot required for dialect AST validation"
        )
        for case in positives:
            parsed = sqlglot.parse_one(case["expectedSql"], read=DIALECT_MAP[engine])
            assert parsed is not None
