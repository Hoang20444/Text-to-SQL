import importlib.util
from pathlib import Path

import pytest

SPEC = importlib.util.spec_from_file_location("compose", Path(__file__).with_name("compose.py"))
compose = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(compose)

RUNTIME = {
    "METADATA_JDBC_URL": "jdbc:postgresql://127.0.0.1:55432/nla_metadata",
    "METADATA_USERNAME": "nla_app",
    "METADATA_PASSWORD": "metadata-secret",
    "PYTHON_AI_TOKEN": "a" * 40,
    "FILE_SERVICE_TOKEN": "f" * 40,
    "NLA_CHINOOK_PG_PASSWORD": "reader-secret",
    "NLA_MYSQL_RSA_PUBLIC_KEY": "C:\\repo\\.local\\mysql.pem",
    "CHINOOK_DOCKER": "true",
}
OIDC = {
    "OIDC_ISSUER_URI": "http://127.0.0.1:8180/realms/nla",
    "OIDC_AUDIENCE": "nla-api",
    "NLA_LOCAL_ANALYST_SUBJECT": "sub-analyst",
}


def test_backend_reaches_host_services_through_docker_host():
    files = compose.render(RUNTIME, OIDC, {})
    backend = files["backend.env"]
    assert backend["METADATA_JDBC_URL"] == (
        "jdbc:postgresql://host.docker.internal:55432/nla_metadata"
    )
    assert backend["NLA_WAREHOUSE_HOST_ROUTES"] == (
        "127.0.0.1=host.docker.internal,localhost=host.docker.internal"
    )
    assert backend["WAREHOUSE_ALLOWED_HOSTS"] == "127.0.0.1,localhost"
    assert backend["OIDC_ISSUER_URI"] == "http://127.0.0.1:8180/realms/nla"
    assert backend["OIDC_JWK_SET_URI"] == (
        "http://host.docker.internal:8180/realms/nla/protocol/openid-connect/certs"
    )
    assert backend["PYTHON_AI_URL"] == "http://python-ai:8000"
    assert backend["FILE_SERVICE_URL"] == "http://file-service:8011"
    assert backend["NLA_MYSQL_RSA_PUBLIC_KEY"] == "/run/nla/mysql-public-key.pem"
    assert backend["NLA_CHINOOK_PG_PASSWORD"] == "reader-secret"


def test_ai_uses_local_ollama_profile_and_shares_the_service_token():
    llm = {"LLM_BASE_URL": "http://127.0.0.1:11434/v1", "LLM_MODEL": "qwen3:4b"}
    files = compose.render(RUNTIME, OIDC, llm)
    ai = files["ai.env"]
    assert ai["LLM_BASE_URL"] == "http://host.docker.internal:11434/v1"
    assert ai["LLM_MODEL"] == "qwen3:4b"
    assert ai["PYTHON_AI_TOKEN"] == files["backend.env"]["PYTHON_AI_TOKEN"]
    assert files["file-service.env"]["FILE_SERVICE_TOKEN"] == RUNTIME["FILE_SERVICE_TOKEN"]
    defaults = compose.render(RUNTIME, OIDC, {})["ai.env"]
    assert defaults["LLM_MODEL"] == compose.DEFAULT_MODEL
    # Without a profile the container uses the same structured-output settings as ollama.py.
    assert defaults["LLM_STRUCTURED_OUTPUT"] == "true"
    assert defaults["LLM_MAX_OUTPUT_TOKENS"] == "1536"
    assert defaults["LLM_REASONING_EFFORT"] == "none"


def test_incomplete_local_settings_stop_before_writing():
    with pytest.raises(SystemExit):
        compose.render({}, OIDC, {})
    with pytest.raises(SystemExit):
        compose.render(RUNTIME, {}, {})
    with pytest.raises(SystemExit):
        compose.render(dict(RUNTIME, METADATA_PASSWORD="a\nb"), OIDC, {})


def test_properties_unescape_windows_paths(tmp_path):
    path = tmp_path / "docker.env"
    path.write_text("# comment\nKEY=C\\:\\\\repo\\\\key.pem\nOTHER=x=y\n", encoding="utf-8")
    assert compose.read_properties(path) == {"KEY": "C:\\repo\\key.pem", "OTHER": "x=y"}
    assert compose.read_properties(tmp_path / "missing.env") == {}
