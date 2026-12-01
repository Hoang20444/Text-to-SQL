"""Sprint 7 (T-7.3.3) tests for ai-service /health and /internal/v1/diagnostics."""

import asyncio
import json

import httpx
from test_app import TOKEN, client, payload
from test_candidate_validation import answer, request_body

import inference_admission
from app import app
from inference_admission import InferenceAdmission


def test_health_and_diagnostics_auth(client):
    health = client.get("/health")
    assert health.status_code == 200 and health.json() == {"status": "ok"}
    assert int(health.headers["X-Processing-Time-Ms"]) >= 0

    unauth = client.post("/internal/v1/diagnostics", json={"correlationId": "diag-1"})
    assert unauth.status_code == 401

    mismatch = client.post(
        "/internal/v1/diagnostics",
        json={"correlationId": "diag-1"},
        headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "other"},
    )
    assert mismatch.status_code == 400


def test_diagnostics_reports_provider_vectordb_and_queue_without_secrets(client, monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.setenv("LLM_API_KEY", "diag-secret-never-return")
    monkeypatch.setenv("LLM_MODEL", "qwen3:4b")
    monkeypatch.setenv("LLM_MAX_CONCURRENT_REQUESTS", "3")
    monkeypatch.setenv("LLM_ADMISSION_TIMEOUT_MS", "350")
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "true")
    monkeypatch.setenv("KNOWLEDGE_EMBEDDING_MODEL", "embeddinggemma:300m")
    app.state.provider_transport = httpx.MockTransport(
        lambda req: (
            httpx.Response(200, json={"data": [{"id": "qwen3:4b"}]})
            if req.url.path.endswith("/models")
            else httpx.Response(404)
        )
    )

    res = client.post(
        "/internal/v1/diagnostics",
        json={"correlationId": "diag-ok", "probeProvider": True},
        headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "diag-ok"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["status"] == "UP"
    assert body["provider"] == {
        "configured": True,
        "kind": "OLLAMA",
        "host": "127.0.0.1",
        "model": "qwen3:4b",
        "reachable": True,
    }
    assert body["vectorDb"]["enabled"] is True
    assert body["vectorDb"]["engine"] == "lancedb"
    assert body["vectorDb"]["ready"] is True
    assert body["queue"] == {
        "configured": True,
        "maxConcurrent": 3,
        "admissionTimeoutMs": 350,
        "activeRequests": 0,
        "waitingRequests": 0,
        "availableSlots": 3,
    }
    assert "diag-secret-never-return" not in res.text
    assert TOKEN not in res.text


def test_diagnostics_reflects_live_queue_and_degraded_states(monkeypatch):
    monkeypatch.setenv("PYTHON_AI_TOKEN", TOKEN)
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.setenv("LLM_MODEL", "qwen3:4b")
    monkeypatch.setenv("LLM_MAX_CONCURRENT_REQUESTS", "1")
    monkeypatch.setenv("LLM_ADMISSION_TIMEOUT_MS", "100")
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "false")

    original = inference_admission._admission
    gate = InferenceAdmission()
    inference_admission._admission = gate

    async def scenario():
        started = asyncio.Event()
        release = asyncio.Event()

        async def respond(_req):
            started.set()
            await release.wait()
            return httpx.Response(
                200,
                json=answer(
                    "SELECT station, AVG(temperature) AS average_temperature FROM analytics.observations GROUP BY station"
                ),
            )

        app.state.provider_transport = httpx.MockTransport(respond)
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as async_client:
                req_body = request_body()
                active = asyncio.create_task(
                    async_client.post(
                        "/internal/v1/text-to-sql",
                        json=req_body,
                        headers={
                            "Authorization": "Bearer " + TOKEN,
                            "X-Correlation-ID": req_body["correlationId"],
                            "X-Execution-Mode": "API",
                        },
                    )
                )
                await asyncio.wait_for(started.wait(), timeout=5)
                diag = await async_client.post(
                    "/internal/v1/diagnostics",
                    json={"correlationId": "diag-busy"},
                    headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "diag-busy"},
                )
                assert diag.status_code == 200
                q = diag.json()["queue"]
                assert q["activeRequests"] == 1 and q["availableSlots"] == 0

                release.set()
                assert (await active).status_code == 200

                monkeypatch.setenv("LLM_MAX_CONCURRENT_REQUESTS", "invalid")
                degraded = await async_client.post(
                    "/internal/v1/diagnostics",
                    json={"correlationId": "diag-bad"},
                    headers={"Authorization": "Bearer " + TOKEN, "X-Correlation-ID": "diag-bad"},
                )
                assert degraded.status_code == 200
                assert degraded.json()["status"] == "DEGRADED"
                assert degraded.json()["queue"]["configured"] is False
        finally:
            inference_admission._admission = original
            if hasattr(app.state, "provider_transport"):
                del app.state.provider_transport

    asyncio.run(scenario())
    _ = json, payload
