#!/usr/bin/env python3
"""Sprint 6 Automated Verification Script for AI & Data Deliverables (T-6.1.1, T-6.2.2, T-6.3.2)."""

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-service"))
sys.path.insert(0, str(ROOT / "data" / "scripts"))

import inference_admission  # noqa: E402
from app import app  # noqa: E402
from inference_admission import InferenceAdmission  # noqa: E402
from pipeline_config import load_sample_pipeline_configs  # noqa: E402
from provision_pipeline import provision as provision_pipeline  # noqa: E402
from quality_checks import (  # noqa: E402
    QUALITY_OBSERVATIONS,
    default_quality_rules,
    evaluate_rules_oracle,
    reconcile_quality_run,
    verify_live_engine_quality,
)
from type_mapping import ENGINES  # noqa: E402

COLUMNS = [
    {"name": "category", "dataType": "STRING", "nullable": True},
    {"name": "amount", "dataType": "DECIMAL", "nullable": True},
]

TRANSFORM = {
    "columns": [
        {"name": "category", "expression": "UPPER(category)"},
        {"name": "total", "expression": "SUM(amount)"},
    ],
    "filter": "amount >= 1",
    "groupBy": ["UPPER(category)"],
}


def verify_transform_compiler(token: str) -> None:
    os.environ["PYTHON_AI_TOKEN"] = token
    configs = load_sample_pipeline_configs(ROOT)
    assert set(configs) == set(ENGINES)
    with TestClient(app) as client:
        for dialect in ENGINES:
            res = client.post(
                "/internal/v1/transform-plan",
                json={
                    "correlationId": f"s6-transform-{dialect.lower()}",
                    "sqlDialect": dialect,
                    "columns": COLUMNS,
                    "transform": TRANSFORM,
                },
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Correlation-ID": f"s6-transform-{dialect.lower()}",
                },
            )
            assert res.status_code == 200, (dialect, res.text)
            body = res.json()
            assert body["names"] == ["category", "total"]
            assert "__nla_input" in body["sql"]

        bad = client.post(
            "/internal/v1/transform-plan",
            json={
                "correlationId": "s6-transform-bad",
                "sqlDialect": "POSTGRESQL",
                "columns": COLUMNS,
                "transform": {
                    "columns": [{"name": "x", "expression": "SUM(amount) + amount"}],
                    "groupBy": [],
                },
            },
            headers={
                "Authorization": f"Bearer {token}",
                "X-Correlation-ID": "s6-transform-bad",
            },
        )
        assert bad.status_code == 422 and bad.json()["error"]["code"] == "SEMANTIC_MODEL_INVALID"
    print(
        "PASS [T-6.1.1 compiler]: TransformCompiler & /internal/v1/transform-plan verified on 3 dialects."
    )


def verify_quality_oracle() -> None:
    ref = {"schema": "nla_import", "name": "quality_observations"}
    oracle = evaluate_rules_oracle(QUALITY_OBSERVATIONS, default_quality_rules(ref))
    assert oracle["required"]["violations"] == "1"
    assert oracle["identifier"]["violations"] == "1"
    assert oracle["amount-range"]["violations"] == "2"
    assert oracle["category-set"]["violations"] == "1"
    assert oracle["row-count"]["violations"] == "0"
    assert oracle["parent-reference"] == {
        "checkedRows": "5",
        "violations": "1",
        "status": "FAILED",
    }
    report = reconcile_quality_run(
        {
            "status": "FAILED",
            "consistency": "PER_CHECK",
            "checks": [{"ruleId": k, **v} for k, v in oracle.items()],
        },
        oracle,
    )
    assert report["status"] == "PASS"
    print("PASS [T-6.2.2 oracle]: 6-rule seeded quality defect oracle & reconciler verified.")


def verify_inference_admission(token: str) -> None:
    os.environ["PYTHON_AI_TOKEN"] = token
    os.environ["LLM_BASE_URL"] = "http://localhost:11434/v1"
    os.environ["LLM_MODEL"] = "qwen3:4b"
    os.environ["LLM_API_KEY"] = "secret-verify-key"
    os.environ["LLM_MAX_CONCURRENT_REQUESTS"] = "1"
    os.environ["LLM_ADMISSION_TIMEOUT_MS"] = "0"
    os.environ["LLM_TIMEOUT_MS"] = "5000"
    os.environ["KNOWLEDGE_ENABLED"] = "false"

    original_gate = inference_admission._admission
    gate = InferenceAdmission()
    inference_admission._admission = gate

    async def scenario() -> None:
        started = asyncio.Event()
        release = asyncio.Event()

        async def respond(_req: httpx.Request) -> httpx.Response:
            if not started.is_set():
                started.set()
                await release.wait()
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "sql": "SELECT COUNT(*) AS n FROM analytics.observations",
                                        "explanation": "Count observations",
                                        "assumptions": [],
                                        "selectedMetrics": [],
                                        "selectedDimensions": [],
                                        "chartRecommendation": {
                                            "type": "number",
                                            "title": "Count",
                                            "x": "n",
                                            "series": [{"column": "n", "label": "Count"}],
                                        },
                                        "confidence": 0.9,
                                        "model": "qwen3:4b",
                                    }
                                )
                            }
                        }
                    ]
                },
            )

        app.state.provider_transport = httpx.MockTransport(respond)
        request_body = {
            "correlationId": "s6-admit",
            "warehouseId": "wh-s6",
            "datasetId": "ds-s6",
            "sqlDialect": "POSTGRESQL",
            "question": "How many observations?",
            "semanticContext": {
                "semanticVersion": "1.0.0",
                "schemaVersion": "1.0.0",
                "timezone": "UTC",
                "referenceTime": "2026-10-21T00:00:00Z",
                "tables": [
                    {
                        "schema": "analytics",
                        "name": "observations",
                        "columns": [{"name": "id", "dataType": "INTEGER"}],
                    }
                ],
                "relationships": [],
                "metrics": [],
                "dimensions": [],
                "businessRules": [],
                "examples": [],
            },
        }
        headers = {
            "Authorization": f"Bearer {token}",
            "X-Correlation-ID": "s6-admit",
            "X-Execution-Mode": "API",
        }
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                active = asyncio.create_task(
                    client.post("/internal/v1/text-to-sql", json=request_body, headers=headers)
                )
                await asyncio.wait_for(started.wait(), timeout=5)
                busy = await client.post(
                    "/internal/v1/text-to-sql", json=request_body, headers=headers
                )
                assert busy.status_code == 503
                assert busy.json()["error"]["code"] == "PROVIDER_UNAVAILABLE"

                bypass = await client.post(
                    "/internal/v1/transform-plan",
                    json={
                        "correlationId": "s6-admit",
                        "sqlDialect": "POSTGRESQL",
                        "columns": COLUMNS,
                        "transform": TRANSFORM,
                    },
                    headers=headers,
                )
                assert bypass.status_code == 200

                release.set()
                done = await active
                assert done.status_code == 200
            assert gate._active == 0 and gate._waiting == 0
        finally:
            inference_admission._admission = original_gate
            if hasattr(app.state, "provider_transport"):
                del app.state.provider_transport

    asyncio.run(scenario())
    print(
        "PASS [T-6.3.2 admission]: Bounded inference queue, 503 overload, bypass & slot release verified."
    )


def verify_live_three_dbs() -> None:
    provision_pipeline(verify=True)
    for engine in ENGINES:
        report = verify_live_engine_quality(engine)
        assert report["seeded"] == "PASS" and report["empty"] == "PASS"
    print(
        "PASS [T-6.1.1 & T-6.2.2 live DB]: 4-layer nla_writer isolation & 6-rule quality SQL counts verified on PG/MySQL/SQL Server."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-docker", action="store_true")
    args = parser.parse_args()
    token = "sprint6-verify-service-secret-token-32chars"
    verify_transform_compiler(token)
    verify_quality_oracle()
    verify_inference_admission(token)
    if not args.skip_docker:
        verify_live_three_dbs()
    else:
        print("SKIP [Live 3-DB]: --skip-docker specified.")
    print("ALL SPRINT 6 AI & DATA CHECKS PASSED.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        sys.exit(1)
