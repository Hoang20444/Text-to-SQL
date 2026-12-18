#!/usr/bin/env python3
"""Sprint 7 Automated Verification Script for AI & Data Deliverables (T-7.1.1, T-7.2.3, T-7.3.3)."""

import argparse
import logging
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-service"))
sys.path.insert(0, str(ROOT / "ai-service" / "tests"))
sys.path.insert(0, str(ROOT / "data" / "scripts"))

from test_app import enable_provider, headers, payload  # noqa: E402

from app import app  # noqa: E402
from verify_evaluation_corpus import (  # noqa: E402
    validate_catalog_rules,
    verify_live_three_engine_equivalence,
)


def verify_provenance_and_diagnostics(token: str) -> None:
    os.environ["PYTHON_AI_TOKEN"] = token
    os.environ["KNOWLEDGE_ENABLED"] = "true"
    os.environ["LLM_MAX_CONCURRENT_REQUESTS"] = "2"
    os.environ["LLM_ADMISSION_TIMEOUT_MS"] = "250"

    with TestClient(app) as client:
        det = client.post(
            "/internal/v1/text-to-sql",
            json={**payload(), "correlationId": "s7-det"},
            headers={
                "Authorization": f"Bearer {token}",
                "X-Correlation-ID": "s7-det",
                "X-Execution-Mode": "DETERMINISTIC",
            },
        )
        assert det.status_code == 200
        assert det.json()["model"] == "deterministic-semantic-examples"
        assert int(det.headers["X-Processing-Time-Ms"]) >= 0

        health = client.get("/health")
        assert health.status_code == 200 and health.json() == {"status": "ok"}

        diag = client.post(
            "/internal/v1/diagnostics",
            json={"correlationId": "s7-diag", "probeProvider": False},
            headers={"Authorization": f"Bearer {token}", "X-Correlation-ID": "s7-diag"},
        )
        assert diag.status_code == 200, diag.text
        body = diag.json()
        assert body["status"] == "UP"
        assert body["vectorDb"]["engine"] == "lancedb" and body["vectorDb"]["ready"] is True
        assert body["queue"]["maxConcurrent"] == 2 and body["queue"]["activeRequests"] == 0
        assert token not in diag.text

    _ = logging, enable_provider, headers
    print(
        "PASS [T-7.2.3 & T-7.3.3]: Model provenance, X-Processing-Time-Ms headers & /internal/v1/diagnostics verified."
    )


def verify_evaluation_suites(skip_docker: bool) -> None:
    counts = validate_catalog_rules()
    assert counts == {"chinook-core": 48, "chinook-analytics": 50, "synthetic-support": 36}
    print(
        f"PASS [T-7.1.1 catalog]: Evaluation suites schema verified ({sum(counts.values())} cases/engine)."
    )
    if not skip_docker:
        live = verify_live_three_engine_equivalence()
        assert live == {"chinook-core": 44, "chinook-analytics": 40}
        print(
            "PASS [T-7.1.1 live DB]: 84 SQL ground-truth queries executed with 100% result equivalence on PG/MySQL/SQL Server."
        )
    else:
        print("SKIP [Live 3-DB]: --skip-docker specified.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-docker", action="store_true")
    args = parser.parse_args()
    token = "sprint7-verify-service-secret-token-32chars"
    verify_provenance_and_diagnostics(token)
    verify_evaluation_suites(args.skip_docker)
    print("ALL SPRINT 7 AI & DATA CHECKS PASSED.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        sys.exit(1)
