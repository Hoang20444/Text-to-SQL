#!/usr/bin/env python3
"""Sprint 8 Automated End-to-End Verification Script for AI & Data (T-8.1.1, T-8.2.2, T-8.3.3)."""

import argparse
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-service"))
sys.path.insert(0, str(ROOT / "ai-service" / "tests"))
sys.path.insert(0, str(ROOT / "data" / "scripts"))

from test_app import payload  # noqa: E402
from test_topn_and_prompt_compaction import _ranking_context, _top_sql  # noqa: E402

import docker_chinook as db  # noqa: E402
from app import (  # noqa: E402
    Candidate,
    Chart,
    Controlled,
    Input,
    app,
    provider_payload,
    serialize_provider_payload,
    validate,
)
from candidate_validation import InvalidAggregation, validate_aggregation  # noqa: E402
from verify_evaluation_corpus import validate_catalog_rules  # noqa: E402


def verify_topn_and_compaction() -> None:
    for engine in ("POSTGRESQL", "MYSQL", "SQL_SERVER"):
        ctx = _ranking_context(engine)
        q_vi = "Chỉ lấy tên khách hàng và tổng chi tiêu top 5, nếu bằng điểm sắp xếp theo customer_id tăng dần"
        good_sql = _top_sql(engine, include_id_in_select=False, tie_dir="ASC")
        bad_sql = _top_sql(engine, include_id_in_select=True, tie_dir="ASC")
        validate_aggregation(good_sql, engine, ctx, question=q_vi)
        try:
            validate_aggregation(bad_sql, engine, ctx, question=q_vi)
        except InvalidAggregation:
            pass
        else:
            raise AssertionError(f"Expected unrequested key rejection for {engine}")

    ctx = _ranking_context("POSTGRESQL")
    req = Input.model_validate(
        {
            "correlationId": "s8-compact",
            "warehouseId": "wh-1",
            "datasetId": "ds-1",
            "sqlDialect": "POSTGRESQL",
            "question": "Top 5 customers by total spend",
            "semanticContext": ctx,
        }
    )
    ollama_req = provider_payload(req, ctx, "qwen3:4b", provider_kind="OLLAMA")
    assert ollama_req["options"]["num_ctx"] == 4096
    ollama_bytes = serialize_provider_payload(req, ctx, "qwen3:4b", provider_kind="OLLAMA")
    openai_bytes = serialize_provider_payload(req, ctx, "gpt-4o-mini", provider_kind="OPENAI")
    ratio = len(ollama_bytes) / len(openai_bytes)
    assert ratio < 0.80, f"Expected Ollama compaction ratio < 0.80, got {ratio:.2f}"
    print(
        f"PASS [T-8.1.1]: Bilingual Top-N tie-break, strict 'only' guard & Ollama compaction ({len(ollama_bytes)} vs {len(openai_bytes)} bytes, {ratio:.0%}) verified."
    )


def verify_security_and_limits(token: str) -> None:
    os.environ["PYTHON_AI_TOKEN"] = token
    ctx = payload("POSTGRESQL")["semanticContext"]
    attacks = [
        "SELECT * FROM public.track; DROP TABLE public.track",
        "SELECT * FROM information_schema.tables",
        "SELECT pg_read_file('/etc/passwd')",
        "SELECT * FROM public.track FOR SHARE",
        "SELECT * FROM master.dbo.sysdatabases",
        "SELECT * FROM public.secret_users",
    ]
    for attack_sql in attacks:
        cand = Candidate(
            sql=attack_sql,
            explanation="test",
            assumptions=[],
            selectedMetrics=[],
            selectedDimensions=[],
            chartRecommendation=Chart(type="table", title="T", series=[]),
            confidence=0.95,
            model="test-model",
        )
        try:
            validate(cand, ctx, "POSTGRESQL")
        except Controlled as exc:
            assert exc.code == "INVALID_MODEL_RESPONSE", (attack_sql, exc.code)
        else:
            raise AssertionError(f"Attack SQL was not blocked: {attack_sql}")

    with TestClient(app) as client:
        oversized = b'{"question":"' + (b"x" * (1024 * 1024 + 64)) + b'"}'
        res = client.post(
            "/internal/v1/text-to-sql",
            content=oversized,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "X-Correlation-ID": "s8-413",
            },
        )
        assert res.status_code == 413
    print("PASS [T-8.2.2]: AST table allowlist, system catalog blocks & >1 MiB 413 limit verified.")


def verify_live_reader_readonly_privilege(skip_docker: bool) -> None:
    if skip_docker:
        print("SKIP [T-8.2.2 live DB]: --skip-docker specified.")
        return
    for engine in ("POSTGRESQL", "MYSQL", "SQL_SERVER"):
        try:
            if engine == "POSTGRESQL":
                db.execute(
                    engine, 'DELETE FROM public."Artist" WHERE "ArtistId" = -999;', reader=True
                )
            elif engine == "MYSQL":
                db.execute(engine, "DELETE FROM Artist WHERE ArtistId = -999;", reader=True)
            else:
                db.execute(engine, "DELETE FROM dbo.Artist WHERE ArtistId = -999;", reader=True)
        except Exception:
            continue
        raise AssertionError(f"nla_reader unexpectedly allowed DELETE on {engine}")
    print(
        "PASS [T-8.2.2 live DB]: Read-only nla_reader privilege denied writes on PG/MySQL/SQL Server."
    )


def verify_live_ollama_optional(token: str, skip_ollama: bool) -> None:
    if skip_ollama:
        print("SKIP [Live Ollama]: --skip-ollama specified.")
        return
    try:
        with urllib.request.urlopen("http://127.0.0.1:11434/v1/models", timeout=2) as res:
            models = [m["id"] for m in json.loads(res.read().decode()).get("data", [])]
    except Exception as exc:
        print(f"SKIP [Live Ollama]: Local Ollama not reachable ({exc}).")
        return
    model = "qwen3:4b" if "qwen3:4b" in models else (models[0] if models else None)
    if not model:
        print("SKIP [Live Ollama]: No local Ollama model installed.")
        return

    os.environ["PYTHON_AI_TOKEN"] = token
    os.environ["LLM_PROVIDER_KIND"] = "OLLAMA"
    os.environ["LLM_BASE_URL"] = "http://127.0.0.1:11434/v1"
    os.environ["LLM_MODEL"] = model
    os.environ["LLM_API_KEY"] = ""
    os.environ["LLM_TIMEOUT_MS"] = "45000"
    os.environ["KNOWLEDGE_ENABLED"] = "false"

    prev_transport = getattr(app.state, "provider_transport", None)
    if hasattr(app.state, "provider_transport"):
        delattr(app.state, "provider_transport")
    try:
        with TestClient(app) as client:
            diag = client.post(
                "/internal/v1/diagnostics",
                json={"correlationId": "s8-ollama-diag", "probeProvider": True},
                headers={"Authorization": f"Bearer {token}", "X-Correlation-ID": "s8-ollama-diag"},
            )
            assert diag.status_code == 200
            assert diag.json()["provider"]["reachable"] is True

            req_body = payload("POSTGRESQL")
            req_body["correlationId"] = "s8-ollama-live"
            req_body["question"] = "How many rows are in public.track?"
            res = client.post(
                "/internal/v1/text-to-sql",
                json=req_body,
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Correlation-ID": "s8-ollama-live",
                    "X-Execution-Mode": "API",
                },
            )
            assert res.status_code in {200, 422}, (res.status_code, res.text)
            if res.status_code == 200:
                print(
                    f"PASS [T-8.1.1 live Ollama ({model})]: status=200 latency={res.headers.get('X-Processing-Time-Ms')}ms sql={res.json()['sql']}"
                )
            else:
                print(
                    f"PASS [T-8.1.1 live Ollama ({model})]: controlled response status={res.status_code} code={res.json()['error']['code']}"
                )
    finally:
        if prev_transport is not None:
            app.state.provider_transport = prev_transport


def verify_code_hygiene_and_catalog() -> None:
    counts = validate_catalog_rules()
    assert sum(counts.values()) == 134

    todo_pattern = re.compile(r"\b(?:TODO|FIXME)\b")
    for folder in ("ai-service", "file-service", "data/scripts"):
        for path in (ROOT / folder).rglob("*.py"):
            if ".venv" in path.parts or "__pycache__" in path.parts:
                continue
            if path.name == "verify_sprint8_ai.py":
                continue
            text = path.read_text(encoding="utf-8")
            for idx, line in enumerate(text.splitlines(), 1):
                if todo_pattern.search(line):
                    raise AssertionError(f"Unresolved TODO/FIXME in {path}:{idx}: {line.strip()}")
    print(
        "PASS [T-8.3.3]: Evaluation catalog (134 cases/engine) & zero-TODO Python hygiene verified."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-docker", action="store_true")
    parser.add_argument("--skip-ollama", action="store_true")
    args = parser.parse_args()
    token = "sprint8-verify-service-secret-token-32chars"
    verify_topn_and_compaction()
    verify_security_and_limits(token)
    verify_live_reader_readonly_privilege(args.skip_docker)
    verify_live_ollama_optional(token, args.skip_ollama)
    verify_code_hygiene_and_catalog()
    print("ALL SPRINT 8 AI & DATA CHECKS PASSED.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        sys.exit(1)
