#!/usr/bin/env python3
"""Run the whole application (backend, AI, file service, frontend) with Docker Compose.

The databases and Keycloak keep running from their own Compose files; the application containers
reach them, and a local Ollama, through the host's published ports on host.docker.internal.

    python data/scripts/docker_chinook.py up   # databases + generated .local/docker.env
    python infra/local/oidc.py init            # Keycloak + .local/oidc/backend.env
    python infra/local/compose.py up           # build and start the application
    python infra/local/compose.py status | logs | down

Secrets are read from the ignored .local files and written only to .local/compose-app/*.env
(mode 600). Values are never printed.
"""

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCAL = ROOT / ".local"
APP = LOCAL / "compose-app"
COMPOSE_FILE = ROOT / "infra/compose.application.yml"
PROJECT = "nla-app"
HOST = "host.docker.internal"
DEFAULT_MODEL = "qwen2.5-coder:7b"
MYSQL_KEY_IN_CONTAINER = "/run/nla/mysql-public-key.pem"

PASSTHROUGH = (
    "METADATA_USERNAME",
    "METADATA_PASSWORD",
    "PYTHON_AI_TOKEN",
    "FILE_SERVICE_TOKEN",
    "NLA_CHINOOK_PG_PASSWORD",
    "NLA_CHINOOK_MYSQL_PASSWORD",
    "NLA_CHINOOK_MSSQL_PASSWORD",
    "NLA_IMPORT_PG_PASSWORD",
    "NLA_IMPORT_MYSQL_PASSWORD",
    "NLA_IMPORT_MSSQL_PASSWORD",
    "NLA_PIPELINE_PG_PASSWORD",
    "NLA_PIPELINE_MYSQL_PASSWORD",
    "NLA_PIPELINE_MSSQL_PASSWORD",
    "NLA_MODEL_MASTER_KEY",
)


def read_properties(path: Path) -> dict:
    """Reads KEY=VALUE lines as written by the local scripts (Java properties escaping)."""
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.lstrip().startswith(("#", "!")) or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.replace("\\\\", "\0").replace("\\:", ":").replace("\0", "\\")
    return values


def to_container(url: str) -> str:
    """Points a loopback URL of the host at the same port through host.docker.internal."""
    for loopback in ("127.0.0.1", "localhost"):
        url = url.replace("//" + loopback + ":", "//" + HOST + ":")
    return url


def render(runtime: dict, oidc: dict, llm: dict) -> dict:
    """Builds the per-container env files from the local runtime, OIDC and LLM settings."""
    missing = [key for key in ("METADATA_PASSWORD", "PYTHON_AI_TOKEN") if not runtime.get(key)]
    if missing or not oidc.get("OIDC_ISSUER_URI"):
        raise SystemExit(
            "Run `python data/scripts/docker_chinook.py up` and `python infra/local/oidc.py init`"
            " first; the generated .local settings are incomplete."
        )
    issuer = oidc["OIDC_ISSUER_URI"]
    backend = {
        "SPRING_PROFILES_ACTIVE": "local",
        "METADATA_JDBC_URL": to_container(
            runtime.get("METADATA_JDBC_URL", "jdbc:postgresql://127.0.0.1:55432/nla_metadata")
        ),
        "CHINOOK_DOCKER": runtime.get("CHINOOK_DOCKER", "true"),
        "WAREHOUSE_ALLOWED_HOSTS": runtime.get("WAREHOUSE_ALLOWED_HOSTS", "127.0.0.1,localhost"),
        "NLA_WAREHOUSE_HOST_ROUTES": f"127.0.0.1={HOST},localhost={HOST}",
        "PYTHON_AI_URL": "http://python-ai:8000",
        "FILE_SERVICE_URL": "http://file-service:8011",
        "OIDC_ISSUER_URI": issuer,
        "OIDC_AUDIENCE": oidc.get("OIDC_AUDIENCE", "nla-api"),
        # Tokens carry the public issuer; keys are fetched over the host port.
        "OIDC_JWK_SET_URI": to_container(issuer.rstrip("/")) + "/protocol/openid-connect/certs",
        "NLA_LOCAL_ANALYST_SUBJECT": oidc.get("NLA_LOCAL_ANALYST_SUBJECT", ""),
        "NLA_LOCAL_VIEWER_SUBJECT": oidc.get("NLA_LOCAL_VIEWER_SUBJECT", ""),
        "NLA_MODEL_PROVIDER_HOSTS": HOST,
    }
    if runtime.get("NLA_MYSQL_RSA_PUBLIC_KEY"):
        backend["NLA_MYSQL_RSA_PUBLIC_KEY"] = MYSQL_KEY_IN_CONTAINER
    for key in PASSTHROUGH:
        if runtime.get(key):
            backend[key] = runtime[key]
    ai = {
        "PYTHON_AI_TOKEN": runtime["PYTHON_AI_TOKEN"],
        "LLM_PROVIDER_KIND": "OLLAMA",
        "LLM_BASE_URL": to_container(llm.get("LLM_BASE_URL", "http://127.0.0.1:11434/v1")),
        "LLM_MODEL": llm.get("LLM_MODEL", DEFAULT_MODEL),
        "LLM_API_KEY": llm.get("LLM_API_KEY", "ollama"),
        "LLM_TIMEOUT_MS": llm.get("LLM_TIMEOUT_MS", "55000"),
        "NLA_MODEL_PROVIDER_HOSTS": HOST,
        "KNOWLEDGE_ENABLED": "true",
        "KNOWLEDGE_ROOT": "/var/lib/nla/knowledge",
        "KNOWLEDGE_EMBEDDING_URL": f"http://{HOST}:11434/v1",
    }
    # Same defaults as the local Ollama profile written by infra/local/ollama.py.
    for key, default in (
        ("LLM_REASONING_EFFORT", "none"),
        ("LLM_MAX_OUTPUT_TOKENS", "1536"),
        ("LLM_STRUCTURED_OUTPUT", "true"),
    ):
        ai[key] = llm.get(key) or default
    files = {"file-service.env": {"FILE_SERVICE_TOKEN": runtime.get("FILE_SERVICE_TOKEN", "")}}
    files["backend.env"] = backend
    files["ai.env"] = ai
    for name, values in files.items():
        for key, value in values.items():
            if "\n" in value or "\r" in value:
                raise SystemExit(f"{name}: {key} must be a single line.")
    return files


def private_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    path.touch(mode=0o600, exist_ok=True)
    path.chmod(0o600)
    path.write_text(text, encoding="utf-8", newline="\n")


def init() -> None:
    runtime = read_properties(LOCAL / "docker.env")
    oidc = read_properties(LOCAL / "oidc/backend.env")
    llm = read_properties(APP / "ollama.env")
    for name, values in render(runtime, oidc, llm).items():
        private_write(APP / name, "".join(f"{k}={v}\n" for k, v in values.items()))
    key = runtime.get("NLA_MYSQL_RSA_PUBLIC_KEY", "")
    target = APP / "mysql-public-key.pem"
    if key and Path(key).is_file():
        private_write(target, Path(key).read_text(encoding="utf-8"))
    elif not target.exists():
        private_write(target, "")
    print(f"Wrote container settings to {APP.relative_to(ROOT)} (values not shown).")


def compose(*args: str) -> int:
    command = ["docker", "compose", "-p", PROJECT, "-f", str(COMPOSE_FILE), *args]
    return subprocess.run(command, cwd=ROOT).returncode


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("action", choices=("init", "up", "down", "status", "logs"))
    action = parser.parse_args().action
    if action == "init":
        init()
        return
    if action == "up":
        init()
        sys.exit(compose("up", "-d", "--build", "--wait"))
    if action == "down":
        sys.exit(compose("down"))
    if action == "status":
        sys.exit(compose("ps"))
    sys.exit(compose("logs", "--tail", "200"))


if __name__ == "__main__":
    main()
