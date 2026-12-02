import datetime as dt
import io
import json
import zipfile
from decimal import Decimal

import fastavro
import pyarrow as pa
import pyarrow.feather as feather
import pyarrow.orc as orc
import pyarrow.parquet as parquet
import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

import app as file_app
from app import app
from readers import InvalidFile, canonical, parse


def parsed(tmp_path, extension, data, **options):
    source = tmp_path / ("input." + extension)
    source.write_bytes(data)
    spool = tmp_path / "rows.ndjson"
    metadata = parse(source, extension, spool, **options)
    rows = [json.loads(line)["row"] for line in spool.read_text(encoding="utf-8").splitlines()]
    return metadata, rows


@pytest.mark.parametrize(
    "extension,delimiter", [("csv", ","), ("tsv", "\t"), ("txt", ";"), ("txt", "|")]
)
def test_delimited_full_inference_and_quoted_values(tmp_path, extension, delimiter):
    content = (
        f"ID{delimiter}Tên nhạc{delimiter}Amount{delimiter}enabled\r\n"
        f'001{delimiter}"a\nb"{delimiter}123.4500{delimiter}true\r\n'
        f"002{delimiter}O'Brien{delimiter}1.00{delimiter}false\r\n"
    )
    metadata, rows = parsed(tmp_path, extension, content.encode("utf-8"))
    assert [c["dataType"] for c in metadata["columns"]] == [
        "STRING",
        "STRING",
        "DECIMAL",
        "BOOLEAN",
    ]
    assert metadata["columns"][1]["name"] == "ten_nhac"
    assert metadata["columns"][1]["sourceName"] == "Tên nhạc"
    assert rows[0] == ["001", "a\nb", "123.4500", "true"]


def test_full_file_not_first_preview_inference(tmp_path):
    values = "value\n" + "1\n" * 25 + "last_is_text\n"
    metadata, rows = parsed(tmp_path, "csv", values.encode("utf-8"))
    assert metadata["columns"][0]["dataType"] == "STRING"
    assert len(rows) == 26


def test_utf16_exact_bigint_and_null(tmp_path):
    metadata, rows = parsed(tmp_path, "tsv", "id\tvalue\n9007199254740993\t\n".encode("utf-16"))
    assert rows[0][0] == "9007199254740993"
    assert metadata["columns"][0]["dataType"] == "BIGINT"
    assert metadata["columns"][1]["nullable"]


@pytest.mark.parametrize(
    "value,expected_type",
    [
        ("+9223372036854775807", "BIGINT"),
        ("-9223372036854775808", "BIGINT"),
        ("-9223372036854775809", "DECIMAL"),
        ("9" * 28, "DECIMAL"),
        ("9" * 29, "STRING"),
        ("9" * 5000, "STRING"),
        ("1.2345e+2", "DECIMAL"),
        ("1.234500000000000000000", "DECIMAL"),
        ("0.00000000000", "DECIMAL"),
        ("0.0e-2147483647", "STRING"),
        ("0e2147483649", "STRING"),
        ("1.23450000001", "STRING"),
        ("1.5e-10", "STRING"),
        ("1.5e+28", "STRING"),
        ("1e+999999999999999999999", "STRING"),
        ("001.5e2", "STRING"),
    ],
)
def test_numeric_inference_fits_warehouse_without_rewriting_cells(tmp_path, value, expected_type):
    metadata, rows = parsed(tmp_path, "csv", f"value\n{value}\n".encode(), delimiter=",")
    assert metadata["columns"][0]["dataType"] == expected_type
    assert rows == [[value]]


def test_string_column_still_validates_late_cells_and_tracks_nulls(tmp_path):
    body = b"value\ntext\n" + b"1\n" * 25 + b'""\n'
    metadata, rows = parsed(tmp_path, "csv", body, delimiter=",")
    assert metadata["columns"][0]["dataType"] == "STRING"
    assert metadata["columns"][0]["nullable"]
    assert rows[-1] == [""]
    with pytest.raises(InvalidFile, match="null byte"):
        parsed(tmp_path, "csv", body + b"bad\x00cell\n", delimiter=",")


@pytest.mark.parametrize("extension", ["json", "jsonl", "ndjson"])
def test_json_union_nested_and_precision(tmp_path, extension):
    records = [
        {"id": 9007199254740993, "label": "Việt", "info": {"x": 1}},
        {"id": 2, "later": True},
    ]
    data = (
        json.dumps(records, ensure_ascii=False)
        if extension == "json"
        else "\n".join(json.dumps(row, ensure_ascii=False) for row in records)
    )
    metadata, rows = parsed(tmp_path, extension, data.encode("utf-8"))
    assert metadata["rowCount"] == 2
    assert rows[0][0] == "9007199254740993"
    assert json.loads(rows[0][2]) == {"x": 1}
    assert rows[0][3] is None


@pytest.mark.parametrize("extension", ["parquet", "feather", "arrow", "ipc", "orc"])
def test_native_formats_exact_decimal_and_temporal(tmp_path, extension):
    table = pa.table(
        {
            "id": pa.array([9007199254740993, 2], type=pa.int64()),
            "amount": pa.array([Decimal("123.4500"), None], type=pa.decimal128(20, 4)),
            "date": [dt.date(2026, 10, 20), dt.date(2026, 10, 21)],
        }
    )
    output = pa.BufferOutputStream()
    if extension == "parquet":
        parquet.write_table(table, output)
    elif extension == "feather":
        feather.write_feather(table, output)
    elif extension == "orc":
        orc.write_table(table, output)
    else:
        with pa.ipc.new_file(output, table.schema) as writer:
            writer.write_table(table)
    metadata, rows = parsed(tmp_path, extension, output.getvalue().to_pybytes())
    assert rows[0] == ["9007199254740993", "123.4500", "2026-10-20"]
    assert [c["dataType"] for c in metadata["columns"]] == ["BIGINT", "DECIMAL", "DATE"]


def test_avro_and_sheet_selection(tmp_path):
    buffer = io.BytesIO()
    fastavro.writer(
        buffer,
        {
            "type": "record",
            "name": "Data",
            "fields": [{"name": "id", "type": "long"}, {"name": "value", "type": "string"}],
        },
        [{"id": 1, "value": "nhạc"}],
    )
    assert parsed(tmp_path, "avro", buffer.getvalue())[1] == [["1", "nhạc"]]
    workbook = Workbook()
    workbook.active.append(["a"])
    workbook.active.append([1])
    sheet = workbook.create_sheet("Nhạc")
    sheet.append(["name", "quantity"])
    sheet.append(["Việt", 3])
    buffer = io.BytesIO()
    workbook.save(buffer)
    metadata, rows = parsed(tmp_path, "xlsx", buffer.getvalue(), sheet="Nhạc")
    assert metadata["sheets"] == ["Sheet", "Nhạc"]
    assert metadata["sheet"] == "Nhạc"
    assert rows == [["Việt", "3"]]


def test_formulas_duplicate_headers_and_bad_row_rejected(tmp_path):
    for data in [b"a,a\n1,2\n", b"a,b\n1,2,3\n", b"a\n", b"a\n\x00\n"]:
        with pytest.raises(InvalidFile):
            parsed(tmp_path, "csv", data)
    workbook = Workbook()
    workbook.active.append(["value"])
    workbook.active.append(["=1+2"])
    buffer = io.BytesIO()
    workbook.save(buffer)
    with pytest.raises(InvalidFile, match="Formula"):
        parsed(tmp_path, "xlsx", buffer.getvalue())
    with pytest.raises(InvalidFile):
        parsed(tmp_path, "sql", b"DROP DATABASE whatever")


def test_xlsx_macros_and_external_links_rejected(tmp_path):
    workbook = Workbook()
    workbook.active.append(["value"])
    workbook.active.append([1])
    buffer = io.BytesIO()
    workbook.save(buffer)
    macro_path = tmp_path / "macro.xlsx"
    with (
        zipfile.ZipFile(buffer, "r") as zin,
        zipfile.ZipFile(macro_path, "w") as zout,
    ):
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.writestr("xl/vbaProject.bin", b"dummy-macro")
    with pytest.raises(InvalidFile, match="Macros"):
        parse(macro_path, "xlsx", tmp_path / "macro.ndjson")


def test_auth_health_and_stream_complete_output(monkeypatch):
    monkeypatch.setenv("FILE_SERVICE_TOKEN", "x" * 40)
    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200 and health.json() == {"status": "ok"}
    assert client.get("/internal/v1/diagnostics").status_code == 401
    headers = {"Authorization": "Bearer " + "x" * 40}
    diag = client.get("/internal/v1/diagnostics", headers=headers)
    assert diag.status_code == 200
    assert diag.json()["status"] == "ok"
    assert diag.json()["maxConcurrent"] == 2
    assert diag.json()["activeJobs"] == 0
    assert diag.json()["availableSlots"] == 2
    assert len(diag.json()["supportedFormats"]) == 13
    assert (
        client.post("/internal/v1/parse", files={"file": ("data.csv", b"a\n1\n")}).status_code
        == 401
    )
    response = client.post(
        "/internal/v1/parse",
        files={"file": ("data.csv", b"a\n1\n2\n")},
        headers=headers,
    )
    assert response.status_code == 200
    lines = [json.loads(line) for line in response.text.splitlines()]
    assert lines[0]["rowCount"] == 2
    assert lines[1:] == [{"row": ["1"]}, {"row": ["2"]}]

    empty = client.post(
        "/internal/v1/parse",
        files={"file": ("empty.csv", b"")},
        headers=headers,
    )
    assert empty.status_code == 422
    assert empty.json()["detail"]["code"] == "FILE_PARSE_ERROR"

    workbook = Workbook()
    workbook.active.append(["value"])
    workbook.active.append(["=1+2"])
    buf = io.BytesIO()
    workbook.save(buf)
    formula_resp = client.post(
        "/internal/v1/parse",
        files={"file": ("formula.xlsx", buf.getvalue())},
        headers=headers,
    )
    assert formula_resp.status_code == 422
    assert "Formula" in formula_resp.json()["detail"]["message"]

    monkeypatch.setattr(file_app, "MAX_UPLOAD", 16)
    too_large = client.post(
        "/internal/v1/parse",
        files={"file": ("big.csv", b"a\n" + b"1\n" * 20)},
        headers=headers,
    )
    assert too_large.status_code == 413


def test_nested_json_numbers_and_limits():
    result = canonical({"amount": Decimal("123.4500"), "data": [Decimal("0.00000000001")]})
    assert '"amount":123.4500' in result
    assert json.loads(result, parse_float=Decimal)["amount"] == Decimal("123.4500")
    with pytest.raises(InvalidFile):
        canonical({"large": "a" * 17000})
    with pytest.raises(InvalidFile):
        canonical({"value": Decimal("NaN")})


def test_oversized_upload_returns_413_and_recovers_diagnostics_slots(monkeypatch):
    token = "file-service-test-token-at-least-32-chars"
    monkeypatch.setenv("FILE_SERVICE_TOKEN", token)
    monkeypatch.setattr(file_app, "MAX_UPLOAD", 1024)
    auth = {"Authorization": f"Bearer {token}"}

    with TestClient(app) as client:
        oversized = client.post(
            "/internal/v1/parse",
            files={"file": ("big.csv", b"a,b\n" + (b"1,2\n" * 400), "text/csv")},
            headers=auth,
        )
        assert oversized.status_code == 413

        empty = client.post(
            "/internal/v1/parse",
            files={"file": ("empty.csv", b"", "text/csv")},
            headers=auth,
        )
        assert empty.status_code == 422

        diag = client.get("/internal/v1/diagnostics", headers=auth)
        assert diag.status_code == 200
        body = diag.json()
        assert body["activeJobs"] == 0
        assert body["availableSlots"] == file_app.MAX_CONCURRENT
