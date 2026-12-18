"""Sprint 8 (T-8.1.1) tests for bilingual Top-N tie-break guards, strict projection, and Ollama prompt compaction."""

import json
from copy import deepcopy
from pathlib import Path

import httpx
import pytest
from test_app import TOKEN, client, headers

from app import Input, app, compact_ollama_context, provider_payload, serialize_provider_payload
from candidate_validation import InvalidAggregation, validate_aggregation

ROOT = Path(__file__).resolve().parents[2]


def _ranking_context(engine="POSTGRESQL"):
    schema = "dbo" if engine == "SQL_SERVER" else "public"
    return {
        "tables": [
            {
                "schema": schema,
                "name": "customer",
                "logicalName": "Customer",
                "description": "",
                "primaryKey": ["customer_id"],
                "foreignKeys": [],
                "columns": [
                    {
                        "name": "customer_id",
                        "dataType": "INTEGER",
                        "description": "",
                        "synonyms": [],
                        "nullable": False,
                    },
                    {
                        "name": "customer_name",
                        "dataType": "STRING",
                        "description": "",
                        "synonyms": [],
                        "nullable": False,
                    },
                ],
            },
            {
                "schema": schema,
                "name": "invoice",
                "logicalName": "Invoice",
                "description": "",
                "primaryKey": ["invoice_id"],
                "foreignKeys": [
                    {
                        "from": {
                            "table": {"schema": schema, "name": "invoice"},
                            "column": "customer_id",
                        },
                        "to": {
                            "table": {"schema": schema, "name": "customer"},
                            "column": "customer_id",
                        },
                    }
                ],
                "columns": [
                    {
                        "name": "invoice_id",
                        "dataType": "INTEGER",
                        "description": "",
                        "synonyms": [],
                        "nullable": False,
                    },
                    {
                        "name": "customer_id",
                        "dataType": "INTEGER",
                        "description": "",
                        "synonyms": [],
                        "nullable": False,
                    },
                    {
                        "name": "total",
                        "dataType": "DECIMAL",
                        "description": "",
                        "synonyms": [],
                        "nullable": True,
                    },
                ],
            },
        ],
        "metrics": [
            {
                "name": "customer_spend",
                "description": "Total customer spend",
                "expression": f"SUM({schema}.invoice.total)",
                "unit": "USD",
                "tableRefs": [{"schema": schema, "name": "invoice"}],
                "compatibleDimensions": ["customer_name"],
                "synonyms": ["chi tiêu"],
            }
        ],
        "dimensions": [
            {
                "name": "customer_name",
                "description": "Customer display name",
                "table": {"schema": schema, "name": "customer"},
                "column": "customer_name",
                "dataType": "STRING",
                "synonyms": ["tên khách hàng"],
            }
        ],
        "relationships": [
            {
                "from": {"table": {"schema": schema, "name": "invoice"}, "column": "customer_id"},
                "to": {"table": {"schema": schema, "name": "customer"}, "column": "customer_id"},
                "cardinality": "MANY_TO_ONE",
            }
        ],
        "examples": [
            {
                "question": "Total spend by customer",
                "sqlDialect": engine,
                "sql": (
                    f"SELECT c.customer_name, SUM(i.total) AS spend FROM {schema}.customer c "
                    f"JOIN {schema}.invoice i ON i.customer_id = c.customer_id "
                    f"GROUP BY c.customer_id, c.customer_name"
                ),
                "selectedMetrics": ["customer_spend"],
                "selectedDimensions": ["customer_name"],
            },
            {
                "question": "Count invoices",
                "sqlDialect": engine,
                "sql": f"SELECT COUNT(*) AS record_count FROM {schema}.invoice",
                "selectedMetrics": [],
                "selectedDimensions": [],
            },
            {
                "question": "Count customers",
                "sqlDialect": engine,
                "sql": f"SELECT COUNT(*) AS record_count FROM {schema}.customer",
                "selectedMetrics": [],
                "selectedDimensions": [],
            },
        ],
        "businessRules": [],
        "semanticVersion": "1.0.0",
        "schemaVersion": "1.0.0",
        "timezone": "UTC",
        "referenceTime": "2026-12-01T00:00:00Z",
    }


def _top_sql(engine: str, *, include_id_in_select: bool, tie_dir: str = "ASC") -> str:
    schema = "dbo" if engine == "SQL_SERVER" else "public"
    top_prefix = "TOP (5) " if engine == "SQL_SERVER" else ""
    limit_suffix = "" if engine == "SQL_SERVER" else " LIMIT 5"
    id_select = "c.customer_id, " if include_id_in_select else ""
    return (
        f"SELECT {top_prefix}{id_select}c.customer_name AS customer_name, "
        f"SUM(i.total) AS total_spend "
        f"FROM {schema}.customer c "
        f"JOIN {schema}.invoice i ON i.customer_id = c.customer_id "
        f"GROUP BY c.customer_id, c.customer_name "
        f"ORDER BY total_spend DESC, c.customer_id {tie_dir}{limit_suffix}"
    )


@pytest.mark.parametrize("engine", ["POSTGRESQL", "MYSQL", "SQL_SERVER"])
@pytest.mark.parametrize(
    ("question", "expected_dir"),
    [
        (
            "Top 5 khách hàng chi tiêu cao nhất, nếu bằng điểm thì sắp xếp theo customer_id tăng dần",
            "ASC",
        ),
        (
            "Top 5 khach hang chi tieu cao nhat, neu bang diem sap xep theo customer_id giam dan",
            "DESC",
        ),
        (
            "Top 5 khách hàng theo tổng chi tiêu, phân định đồng hạng bằng customer_id tăng dần",
            "ASC",
        ),
        (
            "Top 5 customers by total spend, in case of ties order by customer_id descending",
            "DESC",
        ),
    ],
)
def test_bilingual_tiebreak_enforces_grouping_and_direction(engine, question, expected_dir):
    context = _ranking_context(engine)
    valid_sql = _top_sql(engine, include_id_in_select=False, tie_dir=expected_dir)
    validate_aggregation(valid_sql, engine, context, question=question)

    wrong_dir = "DESC" if expected_dir == "ASC" else "ASC"
    wrong_sql = _top_sql(engine, include_id_in_select=False, tie_dir=wrong_dir)
    with pytest.raises(InvalidAggregation, match="primary key"):
        validate_aggregation(wrong_sql, engine, context, question=question)


@pytest.mark.parametrize("engine", ["POSTGRESQL", "MYSQL", "SQL_SERVER"])
@pytest.mark.parametrize(
    "question",
    [
        "List only the customer_name and summed total for top 5 customers, break ties by customer_id ascending",
        "Chỉ lấy tên khách hàng và tổng chi tiêu top 5, nếu bằng điểm thì sắp xếp theo customer_id tăng dần",
    ],
)
def test_strict_only_projection_rejects_unrequested_key_and_repairs_once(
    client, monkeypatch, engine, question
):
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.setenv("LLM_API_KEY", "ollama-local-test")
    monkeypatch.setenv("LLM_MODEL", "qwen3:4b")
    monkeypatch.setenv("KNOWLEDGE_ENABLED", "false")

    context = _ranking_context(engine)
    bad_sql = _top_sql(engine, include_id_in_select=True, tie_dir="ASC")
    good_sql = _top_sql(engine, include_id_in_select=False, tie_dir="ASC")
    with pytest.raises(InvalidAggregation, match="unrequested|SELECT projection"):
        validate_aggregation(bad_sql, engine, context, question=question)

    calls = []

    def provider(request):
        calls.append(json.loads(request.content))
        sql = bad_sql if len(calls) == 1 else good_sql
        content = {
            "sql": sql,
            "explanation": "Top 5 customers ordered by total spend.",
            "assumptions": [],
            "selectedMetrics": [],
            "selectedDimensions": [],
            "chartRecommendation": {
                "type": "bar",
                "title": "Top 5 customers",
                "x": "customer_name",
                "series": [{"column": "total_spend", "label": "Total Spend"}],
            },
            "confidence": 0.94,
            "model": "qwen3:4b",
        }
        return httpx.Response(
            200, json={"choices": [{"message": {"content": json.dumps(content)}}]}
        )

    app.state.provider_transport = httpx.MockTransport(provider)
    response = client.post(
        "/internal/v1/text-to-sql",
        json={
            "correlationId": "test-corr",
            "warehouseId": "wh-test",
            "datasetId": "ds-test",
            "sqlDialect": engine,
            "question": question,
            "semanticContext": context,
        },
        headers=headers("API"),
    )
    assert response.status_code == 200, response.text
    assert len(calls) == 2
    assert "only" in calls[1]["messages"][-1]["content"].lower()
    assert response.json()["sql"] == good_sql


def test_only_projection_allows_key_when_user_explicitly_requests_displaying_it():
    context = _ranking_context("POSTGRESQL")
    question = (
        "Show only customer_id, customer_name and summed total for top 5, "
        "break ties by customer_id ascending"
    )
    sql = _top_sql("POSTGRESQL", include_id_in_select=True, tie_dir="ASC")
    validate_aggregation(sql, "POSTGRESQL", context, question=question)


def test_ollama_prompt_compaction_shrinks_payload_and_preserves_input(monkeypatch):
    monkeypatch.delenv("OLLAMA_NUM_CTX", raising=False)
    context = _ranking_context("POSTGRESQL")
    original = deepcopy(context)

    compacted = compact_ollama_context(context)
    assert context == original
    assert len(compacted["examples"]) == 2
    assert "foreignKeys" not in compacted["tables"][1]
    assert "businessRules" not in compacted
    assert "description" not in compacted["tables"][0]
    assert "nullable" not in compacted["tables"][1]["columns"][2]
    assert compacted["tables"][0]["columns"][0]["nullable"] is False

    request = Input.model_validate(
        {
            "correlationId": "ollama-compact-check",
            "warehouseId": "wh-1",
            "datasetId": "ds-1",
            "sqlDialect": "POSTGRESQL",
            "question": "Top 5 customers by spend",
            "semanticContext": context,
        }
    )
    ollama_body = provider_payload(request, context, "qwen3:4b", provider_kind="OLLAMA")
    assert ollama_body["options"]["num_ctx"] == 4096
    assert ollama_body["messages"][0]["content"].endswith("/no_think")

    ollama_bytes = serialize_provider_payload(request, context, "qwen3:4b", provider_kind="OLLAMA")
    openai_bytes = serialize_provider_payload(
        request, context, "gpt-4o-mini", provider_kind="OPENAI"
    )
    assert len(ollama_bytes) < len(openai_bytes) * 0.80
