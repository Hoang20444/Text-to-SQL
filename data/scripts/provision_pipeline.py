#!/usr/bin/env python3
"""Provision least-privilege nla_writer grants and four typed pipeline layer tables."""

import argparse
import json
import secrets
import sys
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from docker_chinook import CONFIG, LOCAL, ROOT, RUNTIME, execute, init, literal  # noqa: E402
from pipeline_config import load_sample_pipeline_configs  # noqa: E402

SQL_TYPES = {
    "POSTGRESQL": {
        "INTEGER": "bigint",
        "DECIMAL": "decimal(38,10)",
        "BOOLEAN": "boolean",
        "DATE": "date",
        "TIMESTAMP": "timestamp",
    },
    "MYSQL": {
        "INTEGER": "bigint",
        "DECIMAL": "decimal(38,10)",
        "BOOLEAN": "boolean",
        "DATE": "date",
        "TIMESTAMP": "datetime(6)",
    },
    "SQL_SERVER": {
        "INTEGER": "bigint",
        "DECIMAL": "decimal(38,10)",
        "BOOLEAN": "bit",
        "DATE": "date",
        "TIMESTAMP": "datetime2(7)",
    },
}


def quote(engine: str, value: str) -> str:
    if engine == "POSTGRESQL":
        return f'"{value}"'
    if engine == "MYSQL":
        return f"`{value}`"
    return f"[{value}]"


def qualified(engine: str, target: dict[str, str]) -> str:
    return f"{quote(engine, target['schema'])}.{quote(engine, target['name'])}"


def column_type(engine: str, name: str, config: dict[str, Any]) -> str:
    logical_type = config["columnTypes"][name]
    if logical_type == "STRING":
        length = config["maxStringLengths"].get(name)
        if engine in {"POSTGRESQL", "MYSQL"}:
            return f"varchar({length})" if length else "text"
        return f"nvarchar({length})" if length else "nvarchar(max)"
    return SQL_TYPES[engine][logical_type]


def table_statement(
    engine: str,
    target: dict[str, str],
    config: dict[str, Any],
) -> str:
    definitions = []
    required = set(config["requiredColumns"])
    for name in config["columns"]:
        nullability = " NOT NULL" if name in required else " NULL"
        definitions.append(
            f"{quote(engine, name)} {column_type(engine, name, config)}{nullability}"
        )
    return f"CREATE TABLE {qualified(engine, target)} ({', '.join(definitions)});"


def source_grants(engine: str, config: dict[str, Any]) -> list[str]:
    principal = "'nla_writer'@'%'" if engine == "MYSQL" else "nla_writer"
    return [
        f"GRANT SELECT ON {qualified(engine, source)} TO {principal};"
        for source in config["sourceObjects"]
    ]


def target_grants(engine: str, config: dict[str, Any]) -> list[str]:
    names = [qualified(engine, config[key]) for key in ("raw", "stage", "warehouse", "mart")]
    if engine == "MYSQL":
        statements = [
            f"GRANT SELECT,INSERT,DELETE ON {name} TO 'nla_writer'@'%';" for name in names
        ]
        statements.append(
            f"GRANT SELECT ON {qualified(engine, config['mart'])} TO 'nla_reader'@'%';"
        )
        return statements
    statements = [f"GRANT SELECT, INSERT, DELETE ON {name} TO nla_writer;" for name in names]
    statements.append(f"GRANT SELECT ON {qualified(engine, config['mart'])} TO nla_reader;")
    return statements


def _run_sql(engine: str, statements: list[str], database: str) -> None:
    sql = "\n".join(statements)
    if engine == "SQL_SERVER":
        sql += "\nGO\n"
    execute(engine, sql, database)


def provision_engine(engine: str, config: dict[str, Any], values: dict[str, str]) -> None:
    engine_suffixes = {
        "POSTGRESQL": "PG",
        "MYSQL": "MYSQL",
        "SQL_SERVER": "MSSQL",
    }
    key = f"NLA_PIPELINE_{engine_suffixes[engine]}_PASSWORD"
    if key not in values:
        values[key] = "Nla_" + secrets.token_urlsafe(27) + "9!"
        CONFIG.write_text("".join(f"{name}={value}\n" for name, value in values.items()))
        CONFIG.chmod(0o600)

    database = "nla_chinook"
    password = literal(values[key])

    for layer in ("raw", "stage", "warehouse", "mart"):
        target = config[layer]
        statement = table_statement(engine, target, config)
        if engine == "SQL_SERVER":
            statement = (
                f"IF OBJECT_ID(N'{target['schema']}.{target['name']}',N'U') IS NULL " + statement
            )
        else:
            statement = statement.replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1)
        _run_sql(engine, [statement], database)

    if engine == "POSTGRESQL":
        exists = execute(engine, "SELECT count(*) FROM pg_roles WHERE rolname='nla_writer';")
        if exists == "0":
            execute(
                engine,
                f"CREATE ROLE nla_writer LOGIN PASSWORD {password} "
                "NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;",
            )
        else:
            execute(engine, f"ALTER ROLE nla_writer WITH PASSWORD {password};")
        execute(engine, "GRANT CONNECT ON DATABASE nla_chinook TO nla_writer;")
        grants = ["GRANT USAGE ON SCHEMA public TO nla_writer;"]
        grants.extend(source_grants(engine, config))
        grants.extend(target_grants(engine, config))
        _run_sql(engine, grants, database)
    elif engine == "MYSQL":
        exists = execute(
            engine,
            "SELECT COUNT(*) FROM mysql.user WHERE user='nla_writer' AND host='%';",
        )
        if exists == "0":
            execute(engine, f"CREATE USER 'nla_writer'@'%' IDENTIFIED BY {password};")
        else:
            execute(engine, f"ALTER USER 'nla_writer'@'%' IDENTIFIED BY {password};")
        _run_sql(engine, source_grants(engine, config) + target_grants(engine, config), database)
    else:
        login_exists = execute(
            engine,
            "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.sql_logins WHERE name='nla_writer';\nGO\n",
        )
        if login_exists == "0":
            execute(
                engine,
                f"CREATE LOGIN [nla_writer] WITH PASSWORD={password},CHECK_POLICY=ON;\nGO\n",
            )
        else:
            execute(engine, f"ALTER LOGIN [nla_writer] WITH PASSWORD={password};\nGO\n")
        user_exists = execute(
            engine,
            "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.database_principals WHERE name='nla_writer';\nGO\n",
            database,
        )
        statements = []
        if user_exists == "0":
            statements.append("CREATE USER [nla_writer] FOR LOGIN [nla_writer];")
        statements.extend(source_grants(engine, config))
        statements.extend(target_grants(engine, config))
        _run_sql(engine, statements, database)

    marker = LOCAL / f"pipeline-{engine}.json"
    marker.write_text(
        json.dumps(
            {
                "engine": engine,
                "writer": "nla_writer",
                "tables": [config[layer] for layer in ("raw", "stage", "warehouse", "mart")],
            },
            indent=2,
        )
        + "\n"
    )


def verify_pipeline_writer(engine: str, config: dict[str, Any]) -> None:
    """Verify nla_writer can read sources and write all 4 pipeline layers, but cannot mutate sources or DDL."""
    database = "nla_chinook"
    prefix = "SET NOCOUNT ON; " if engine == "SQL_SERVER" else ""
    suffix = "\nGO\n" if engine == "SQL_SERVER" else ""
    source = config["sourceObjects"][0]
    source_name = qualified(engine, source)

    src_count = int(
        execute(
            engine,
            f"{prefix}SELECT COUNT(*) FROM {source_name};{suffix}",
            db=database,
            writer=True,
        )
    )
    if src_count <= 0:
        raise RuntimeError(f"{engine}: nla_writer cannot read source table {source_name}")

    probe_country = "'__nla_pipeline_probe__'"
    c_col = quote(engine, "country")
    t_col = quote(engine, "total")
    layers = ("raw", "stage", "warehouse", "mart")
    roundtrip_stmts = []
    cleanup_stmts = []
    for layer in layers:
        table = qualified(engine, config[layer])
        cleanup_stmts.append(f"DELETE FROM {table} WHERE {c_col} = {probe_country};")
        roundtrip_stmts.append(
            f"INSERT INTO {table} ({c_col}, {t_col}) VALUES ({probe_country}, 12.34);"
        )
        roundtrip_stmts.append(f"SELECT COUNT(*) FROM {table} WHERE {c_col} = {probe_country};")
    try:
        execute(engine, "\n".join(cleanup_stmts) + suffix, db=database, writer=True)
        out = execute(
            engine, prefix + "\n".join(roundtrip_stmts) + suffix, db=database, writer=True
        )
        seen = [int(line.strip()) for line in out.splitlines() if line.strip().isdigit()]
        if seen != [1, 1, 1, 1]:
            raise RuntimeError(f"{engine}: nla_writer 4-layer probe mismatch: {seen}")
    finally:
        execute(engine, "\n".join(cleanup_stmts) + suffix, db=database, writer=True)

    mart_name = qualified(engine, config["mart"])
    execute(engine, f"{prefix}SELECT COUNT(*) FROM {mart_name};{suffix}", db=database, reader=True)

    for denied_sql in (
        f"DELETE FROM {source_name} WHERE 1=0;{suffix}",
        f"CREATE TABLE {qualified(engine, {'schema': config['mart']['schema'], 'name': '__nla_writer_denied'})} (id INT);{suffix}",
    ):
        try:
            execute(engine, denied_sql, db=database, writer=True)
        except RuntimeError:
            continue
        raise RuntimeError(
            f"{engine}: nla_writer privilege isolation check failed for {denied_sql}"
        )


def provision(verify: bool = False) -> None:
    configs = load_sample_pipeline_configs(ROOT)
    values = init()
    for engine, config in configs.items():
        provision_engine(engine, config, values)
        if verify:
            verify_pipeline_writer(engine, config)
    runtime = (
        dict(line.split("=", 1) for line in RUNTIME.read_text().splitlines() if line)
        if RUNTIME.exists()
        else {}
    )
    runtime.update(values)
    RUNTIME.write_text("".join(f"{name}={value}\n" for name, value in runtime.items()))
    RUNTIME.chmod(0o600)
    print("Provisioned configured pipeline writers and typed raw/staging/warehouse/mart tables.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    provision(verify=args.verify)


if __name__ == "__main__":
    main()
