import json

import httpx
import pytest
import sqlglot
from fastapi.testclient import TestClient

from app import app
from chart_intent import (
    calendar_year_start,
    chart_from_output,
    chart_output_aliases,
    funnel_thresholds,
    repair_numeric_year,
    repair_window_projection,
    requested_chart_contract,
    restrict_funnel_stages,
)


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("Dựng lịch nhiệt cho năm nay", "calendar"),
        ("Render a calendar heatmap for the observed dates", "calendar"),
        ("Vẽ cột chồng theo tháng và khu vực", "stacked-bar"),
        ("Chọn Bump chart với số gốc của từng nhóm", "bump"),
        ("Previous question context: scatter plot\nFollow-up question: Vẽ phễu mua lại", "funnel"),
        ("Vẽ scatter và calendar heatmap", None),
        ("Xem số mẫu có tag 'bubble chart'", None),
    ],
)
def test_only_one_explicit_chart_contract(question, expected):
    result = requested_chart_contract(question)
    assert (result[0] if result else None) == expected


def test_chart_prompt_preserves_window_grain_and_original_rank_values():
    _, combo = requested_chart_contract("Vẽ cột kết hợp đường")
    _, bump = requested_chart_contract("Vẽ bump chart")
    assert "group first, then apply the window" in combo
    assert "original metric series" in bump
    assert "derives within-period ranks" in bump


def test_only_an_explicit_list_requires_result_aliases():
    question = "Tính lại doanh số. Trả genre (tên nhóm) và revenue. Vẽ Pareto."
    assert chart_output_aliases(question) == ()
    assert chart_output_aliases("Tính lại doanh số. Trả period, country và revenue. Vẽ bump.") == (
        "period",
        "country",
        "revenue",
    )
    assert chart_output_aliases("Return a table with relevant columns. Draw a bump chart.") == ()


def test_long_series_can_be_grounded_when_model_omits_the_group():
    hint = chart_from_output(
        "stacked-bar",
        ("period", "country", "revenue"),
        {"type": "stacked-bar", "x": "period", "series": [{"column": "revenue"}]},
    )
    assert hint["x"] == "period"
    assert hint["group"] == "country"
    assert hint["series"] == [{"column": "revenue", "label": "revenue"}]


def test_hint_reads_visible_outputs_and_preserves_declared_series_order():
    proposed = {
        "type": "combo",
        "x": "period",
        "series": [{"column": "NET", "label": "Net"}, {"column": "ROLLUP", "label": "YTD"}],
    }
    hint = chart_from_output("combo", ("Period", "net", "rollup"), proposed)
    assert hint["x"] == "Period"
    assert [series["column"] for series in hint["series"]] == ["net", "rollup"]
    assert chart_from_output("combo", ("Period", "net", "hidden"), proposed) is None
    assert chart_from_output("combo", ("Period", "net", "NET"), proposed) is None


def test_funnel_keeps_order_out_of_the_data_series():
    hint = chart_from_output("funnel", ("stage", "customers", "stage_order"), {"type": "table"})
    assert hint["x"] == "stage"
    assert hint["order"] == "stage_order"
    assert hint["series"][0]["column"] == "customers"


def test_window_projection_repair_preserves_named_input_at_same_grain():
    sql = (
        "WITH period_totals AS (SELECT month AS period, SUM(sales) AS base_total "
        "FROM sales_data GROUP BY month), running AS (SELECT period, "
        "SUM(base_total) OVER (ORDER BY period) AS running_total FROM period_totals) "
        "SELECT period, base_total AS revenue, running_total FROM running"
    )
    aliases = chart_output_aliases(
        "Trả period kiểu date, revenue và running_total. Vẽ cột kết hợp đường."
    )
    assert aliases == ("period", "revenue", "running_total")
    ast = sqlglot.parse_one(sql)
    assert repair_window_projection(ast, aliases)
    assert ast.args["with_"].expressions[1].this.named_selects == [
        "period",
        "running_total",
        "base_total",
    ]
    deduplicated = sqlglot.parse_one(
        sql.replace("running AS (SELECT", "running AS (SELECT DISTINCT")
    )
    assert not repair_window_projection(deduplicated, aliases)


def test_funnel_excludes_unrequested_stages_and_keeps_explicit_thresholds():
    thresholds = funnel_thresholds("Đếm khách đạt ít nhất 2, 5, 7 và 8 hóa đơn.")
    assert thresholds == (2, 5, 7, 8)
    assert not funnel_thresholds("Tag 'at least 2, 5', sort by customer name")
    assert funnel_thresholds(
        "Previous question context: at least 2, 5 orders.\n"
        "Follow-up question: at least 3, 6, and 9 invoices."
    ) == (3, 6, 9)
    assert not funnel_thresholds("Count at least 2, 5 and 7.5 events")
    source = sqlglot.parse_one(
        "WITH group_counts AS (SELECT stage, step_order, customers FROM source_counts) "
        "SELECT stage, step_order, customers FROM group_counts WHERE customers >= 0"
    )
    assert restrict_funnel_stages(source, thresholds)
    assert "customers >= 0 AND step_order IN (2, 5, 7, 8)" in source.sql()
    assert not restrict_funnel_stages(
        sqlglot.parse_one(
            "WITH stats AS (SELECT stage, step_order FROM source_counts) "
            "SELECT stage, step_order, COUNT(*) OVER () AS customers FROM stats"
        ),
        thresholds,
    )


@pytest.mark.parametrize("group", ["1", "period", "CAST(paid_at AS DATE)"])
def test_year_start_repair_changes_the_group_key_through_a_known_cte(group):
    source = sqlglot.parse_one(
        "WITH grouped AS ("
        "SELECT CAST(paid_at AS DATE) AS period, channel, SUM(net) AS revenue "
        "FROM billing.ledger GROUP BY " + group + ", channel) "
        "SELECT period, channel, revenue FROM grouped",
        read="postgres",
    )
    assert calendar_year_start(source, "period") == "repaired"
    assert "CAST(DATE_TRUNC('YEAR', paid_at) AS DATE) AS period" in source.sql(dialect="postgres")
    assert calendar_year_start(source, "period") == "valid"


def test_year_start_requires_the_correct_group_and_output_lineage():
    source = sqlglot.parse_one(
        "WITH other AS (SELECT DATE_TRUNC('year', paid_at) FROM sales) "
        "SELECT CAST(paid_at AS DATE) AS period, SUM(net) AS revenue FROM sales "
        "GROUP BY period, paid_at",
        read="postgres",
    )
    assert calendar_year_start(source, "period") == "invalid"


def test_combo_keeps_revenue_bars_before_the_known_cumulative_series():
    hint = chart_from_output(
        "combo",
        ("period", "revenue", "running_total"),
        {
            "type": "combo",
            "x": "period",
            "series": [{"column": "running_total"}, {"column": "revenue"}],
        },
    )
    assert [item["column"] for item in hint["series"]] == ["revenue", "running_total"]


def test_numeric_year_conversion_respects_group_grain_and_explicit_output_type():
    query = sqlglot.parse_one(
        "SELECT TO_CHAR(paid_at, 'YYYY') AS period, SUM(net) AS revenue "
        "FROM billing.ledger GROUP BY TO_CHAR(paid_at, 'YYYY')",
        read="postgres",
    )
    assert not repair_numeric_year(query, "Return period as a label.")
    assert repair_numeric_year(query, "Trả period (năm dạng số), revenue.")
    sql = query.sql(dialect="postgres")
    assert sql.count("CAST(EXTRACT(YEAR FROM paid_at) AS INT)") == 2
    assert "TO_CHAR" not in sql


@pytest.mark.parametrize("invalid_type", ["syntax", "outside_schema", "missing_alias"])
def test_ollama_chart_generation_validates_then_repairs_only_eligible_sql(
    monkeypatch, invalid_type
):
    token = "chart-verification-fixture-token-at-least-32"
    monkeypatch.setenv("PYTHON_AI_TOKEN", token)
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.setenv("LLM_MODEL", "qwen3:4b")
    monkeypatch.setenv("LLM_STRUCTURED_OUTPUT", "true")
    calls = []
    valid = (
        "SELECT day AS period, amount AS revenue, "
        "SUM(amount) OVER (ORDER BY day) AS running_revenue FROM analytics.measurements"
    )
    invalid = {
        "syntax": "SELECT (amount FROM analytics.measurements",
        "outside_schema": valid.replace("analytics.measurements", "foreign.measurements"),
        "missing_alias": valid.replace("AS running_revenue", "AS wrong_alias"),
    }[invalid_type]

    def provider(request):
        payload = json.loads(request.content)
        calls.append(payload)
        sql = invalid if len(calls) == 1 else valid
        result = {"sql": sql, "confidence": 0.9}
        return httpx.Response(
            200,
            json={
                "model": "qwen3:4b",
                "choices": [{"message": {"content": json.dumps(result)}}],
            },
        )

    monkeypatch.setattr(
        app.state, "provider_transport", httpx.MockTransport(provider), raising=False
    )
    response = TestClient(app).post(
        "/internal/v1/text-to-sql",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Execution-Mode": "API",
            "X-Correlation-ID": "chart-verification",
        },
        json={
            "correlationId": "chart-verification",
            "warehouseId": "warehouse",
            "datasetId": "dataset",
            "sqlDialect": "POSTGRESQL",
            "question": (
                "Đọc số liệu bảng measurements. Trả period, revenue và running_revenue. "
                "Vẽ cột kết hợp đường."
            ),
            "semanticContext": {
                "tables": [
                    {
                        "schema": "analytics",
                        "name": "measurements",
                        "columns": [
                            {"name": "day", "dataType": "DATE"},
                            {"name": "amount", "dataType": "DECIMAL"},
                        ],
                    }
                ],
                "metrics": [],
                "dimensions": [],
                "relationships": [],
                "examples": [],
                "businessRules": [],
                "schemaVersion": "catalog-v1",
                "semanticVersion": "1.0.0",
                "timezone": "UTC",
                "referenceTime": "2025-01-01T00:00:00Z",
            },
        },
    )

    assert (
        "chartRecommendation"
        not in calls[0]["response_format"]["json_schema"]["schema"]["anyOf"][0]["properties"]
    )
    if invalid_type == "outside_schema":
        assert len(calls) == 1
        assert response.status_code == 502
    else:
        assert len(calls) == 2
        assert response.status_code == 200, response.text
        assert response.json()["sql"] == valid
        assert response.json()["chartRecommendation"]["type"] == "combo"
        assert response.json()["model"] == "qwen3:4b"
