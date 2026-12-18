from app import Input, SemanticContextSelector
from context_index import get_schema_index


def test_catalog_indexes_meaningful_metadata_without_schema_renderer_labels():
    index = get_schema_index(
        {
            "tables": [
                {
                    "schema": "analytics",
                    "name": "account",
                    "logicalName": "Hồ sơ khách hàng",
                    "grain": "Customer portfolio",
                    "columns": [
                        {
                            "name": "joined_at",
                            "dataType": "TIMESTAMP",
                            "nullable": True,
                            "description": "Ngày kích hoạt",
                            "synonyms": ["onboarding"],
                        }
                    ],
                }
            ]
        }
    )
    labels = index["tableTerms"][0]
    assert {"analytics", "account", "portfolio", "khach", "kich", "onboarding"} <= labels
    assert {"column", "nullable", "timestamp", "true", "description", "logical"}.isdisjoint(labels)


def test_selector_does_not_add_unrelated_tables_for_the_word_column():
    context = {
        "tables": [
            {
                "schema": "analytics",
                "name": "accounts",
                "columns": [
                    {"name": "registered_at", "dataType": "TIMESTAMP", "synonyms": ["onboarding"]}
                ],
            },
            {
                "schema": "analytics",
                "name": "customers",
                "columns": [{"name": "region", "dataType": "STRING"}],
            },
        ],
        "metrics": [],
        "dimensions": [],
        "relationships": [],
        "examples": [],
        "businessRules": [],
        "semanticVersion": "test",
        "schemaVersion": "test",
        "referenceTime": "2026-12-02T00:00:00Z",
        "timezone": "UTC",
    }
    request = Input.model_validate(
        {
            "correlationId": "test-index",
            "warehouseId": "test-warehouse",
            "datasetId": "test-dataset",
            "sqlDialect": "POSTGRESQL",
            "question": "List the column for onboarding",
            "semanticContext": context,
        }
    )
    selected = SemanticContextSelector().select(request, offline=False)
    assert [table["name"] for table in selected["tables"]] == ["accounts"]
    assert selected["examples"] == []
