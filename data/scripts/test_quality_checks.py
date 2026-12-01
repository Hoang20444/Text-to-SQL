"""Unit tests for Sprint 6 seeded quality defect oracle and Backend run reconciliation."""

import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from quality_checks import (  # noqa: E402
    QUALITY_OBSERVATIONS,
    default_quality_rules,
    evaluate_rules_oracle,
    passing_quality_rules,
    reconcile_quality_run,
)

TABLE_REF = {"schema": "nla_import", "name": "quality_observations"}


def test_seeded_observations_trigger_exact_violations_on_all_six_rules():
    oracle = evaluate_rules_oracle(QUALITY_OBSERVATIONS, default_quality_rules(TABLE_REF))
    assert oracle == {
        "required": {"checkedRows": "6", "violations": "1", "status": "FAILED"},
        "identifier": {"checkedRows": "6", "violations": "1", "status": "FAILED"},
        "amount-range": {"checkedRows": "6", "violations": "2", "status": "FAILED"},
        "category-set": {"checkedRows": "6", "violations": "1", "status": "FAILED"},
        "row-count": {"checkedRows": "6", "violations": "0", "status": "PASSED"},
        "parent-reference": {"checkedRows": "5", "violations": "1", "status": "FAILED"},
    }


def test_empty_and_passing_configurations():
    empty = evaluate_rules_oracle([], default_quality_rules(TABLE_REF))
    assert empty["row-count"] == {"checkedRows": "0", "violations": "1", "status": "FAILED"}
    for rule_id in ("required", "identifier", "amount-range", "category-set", "parent-reference"):
        assert empty[rule_id] == {"checkedRows": "0", "violations": "0", "status": "PASSED"}

    passing = evaluate_rules_oracle(QUALITY_OBSERVATIONS, passing_quality_rules(TABLE_REF))
    assert "identifier" not in passing
    assert all(val["status"] == "PASSED" and val["violations"] == "0" for val in passing.values())


def test_reconcile_quality_run_detects_mismatches():
    oracle = evaluate_rules_oracle(QUALITY_OBSERVATIONS, default_quality_rules(TABLE_REF))
    payload = {
        "status": "FAILED",
        "consistency": "PER_CHECK",
        "checks": [{"ruleId": rule_id, **vals} for rule_id, vals in oracle.items()],
    }
    assert reconcile_quality_run(payload, oracle)["status"] == "PASS"

    tampered = {**payload, "checks": list(payload["checks"])}
    tampered["checks"][0] = {**tampered["checks"][0], "violations": "0"}
    with pytest.raises(AssertionError, match="Check mismatch"):
        reconcile_quality_run(tampered, oracle)
