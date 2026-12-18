"""Sprint 7 (T-7.2.3) tests for model provenance, latency/trace headers, and clean log hygiene."""

import json
import logging

import httpx
import pytest
from fastapi.testclient import TestClient
from test_app import TOKEN, client, enable_provider, headers, payload, provider_response
from test_workbench import envelope as business_payload

from app import app


def test_model_provenance_tracks_actual_deterministic_and_compiler_models(client, monkeypatch):
    det_res = client.post("/internal/v1/text-to-sql", json=payload(), headers=headers())
    assert det_res.status_code == 200
    assert det_res.json()["model"] == "deterministic-semantic-examples"
    assert int(det_res.headers["X-Processing-Time-Ms"]) >= 0
    assert det_res.headers["X-Correlation-ID"] == "test-corr"

    biz_res = client.post(
        "/internal/v1/business-plan",
        json={
            **business_payload(),
            "selection": {"metrics": ["total_value"], "dimensions": ["channel"]},
        },
        headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "workbench-test"},
    )
    assert biz_res.status_code == 200
    assert biz_res.json()["model"] == "semantic-compiler"
    assert int(biz_res.headers["X-Processing-Time-Ms"]) >= 0

    raw_answer = provider_response()
    api_envelope = {**raw_answer, "model": "qwen3:4b-instruct-2507"}
    enable_provider(monkeypatch, response_body=api_envelope)
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "false")
    api_res = client.post("/internal/v1/text-to-sql", json=payload(), headers=headers(mode="API"))
    assert api_res.status_code == 200
    assert api_res.json()["model"] == "qwen3:4b-instruct-2507"


def test_secret_echo_in_provider_output_is_rejected_without_leaking(client, monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL", "https://llm.example.test/v1")
    monkeypatch.setenv("LLM_API_KEY", "super-secret-provider-key-999")
    monkeypatch.setenv("LLM_MODEL", "configured-test-model")
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "false")
    leaked = provider_response()
    content = json.loads(leaked["choices"][0]["message"]["content"])
    content["explanation"] = "Echo super-secret-provider-key-999"
    leaked["choices"][0]["message"]["content"] = json.dumps(content)
    app.state.provider_transport = httpx.MockTransport(
        lambda _req: httpx.Response(200, json=leaked)
    )

    res = client.post("/internal/v1/text-to-sql", json=payload(), headers=headers(mode="API"))
    assert res.status_code == 502
    assert res.json()["error"]["code"] == "INVALID_MODEL_RESPONSE"
    assert "super-secret-provider-key-999" not in res.text
    assert int(res.headers["X-Processing-Time-Ms"]) >= 0


def test_error_responses_attach_latency_sanitize_correlation_and_keep_logs_clean(
    client, monkeypatch, caplog
):
    secret_key = "audit-log-secret-api-key-123456"
    monkeypatch.setenv("LLM_BASE_URL", "https://llm.example.test/v1")
    monkeypatch.setenv("LLM_API_KEY", secret_key)
    monkeypatch.setenv("LLM_MODEL", "configured-test-model")
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "false")
    app.state.provider_transport = httpx.MockTransport(
        lambda _req: httpx.Response(500, json={"error": "upstream failure " + secret_key})
    )

    with caplog.at_level(logging.DEBUG):
        err = client.post("/internal/v1/text-to-sql", json=payload(), headers=headers(mode="API"))
        mismatch = client.post(
            "/internal/v1/text-to-sql",
            json=payload(),
            headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "bad\x07corr"},
        )
        unauth = client.post("/internal/v1/text-to-sql", json=payload())

    assert err.status_code == 503
    assert err.json()["error"]["code"] == "PROVIDER_UNAVAILABLE"
    assert int(err.headers["X-Processing-Time-Ms"]) >= 0
    assert mismatch.status_code == 400
    assert mismatch.headers["X-Correlation-ID"] == "badcorr"
    assert int(mismatch.headers["X-Processing-Time-Ms"]) >= 0
    assert unauth.status_code == 401
    assert int(unauth.headers["X-Processing-Time-Ms"]) >= 0

    logs = "\n".join(rec.getMessage() for rec in caplog.records)
    for forbidden in (TOKEN, secret_key, "Traceback"):
        assert forbidden not in err.text
        assert forbidden not in logs
