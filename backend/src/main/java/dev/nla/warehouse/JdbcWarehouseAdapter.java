package dev.nla.warehouse;

import dev.nla.common.Json;
import java.sql.*;
import java.time.*;
import java.util.*;

public abstract class JdbcWarehouseAdapter implements WarehouseAdapter {
  protected final boolean tls;
  private final String mysqlRsaPublicKey;
  private Map<String, String> hostRoutes = Map.of();

  protected JdbcWarehouseAdapter(boolean tls) {
    this(tls, "");
  }

  /** mysqlRsaPublicKey: MySQL 8 server key file for caching_sha2 login without TLS (local). */
  protected JdbcWarehouseAdapter(boolean tls, String mysqlRsaPublicKey) {
    this.tls = tls;
    this.mysqlRsaPublicKey = mysqlRsaPublicKey == null ? "" : mysqlRsaPublicKey;
  }

  /**
   * Deployment routes from a registered host to the address this process can reach (T-8.3.2). In
   * Docker Compose the backend container reaches warehouses published on the host's 127.0.0.1
   * through host.docker.internal. The allowlist is still checked against the registered host.
   */
  void routeHosts(Map<String, String> routes) {
    hostRoutes = Map.copyOf(routes);
  }

  /** The host to open a connection to: the registered host, or its configured route. */
  protected String host(Map<String, Object> w) {
    String registered = Json.str(w, "host");
    return hostRoutes.getOrDefault(registered, registered);
  }

  protected abstract String jdbcUrl(Map<String, Object> w);

  /** URL for writer principals (T-5.2.1); the same as the reader URL unless an engine differs. */
  protected String jdbcWriterUrl(Map<String, Object> w) {
    return jdbcUrl(w);
  }

  public Connection connect(Map<String, Object> w, String password) throws SQLException {
    return DriverManager.getConnection(jdbcUrl(w), properties(w, password));
  }

  /**
   * Connection for an import/ingestion writer. The caller passes the warehouse with the writer's
   * username; the reader account is never used to write.
   */
  public Connection connectForWrite(Map<String, Object> w, String password) throws SQLException {
    return DriverManager.getConnection(jdbcWriterUrl(w), properties(w, password));
  }

  private Properties properties(Map<String, Object> w, String password) {
    Properties props = new Properties();
    props.setProperty("user", Json.str(w, "username"));
    props.setProperty("password", password);
    props.setProperty("connectTimeout", engine().equals("POSTGRESQL") ? "5" : "5000");
    props.setProperty("socketTimeout", engine().equals("POSTGRESQL") ? "20" : "20000");
    if (engine().equals("MYSQL") && !tls) {
      // Without TLS, MySQL 8 caching_sha2 login needs the server RSA key. Use the saved key file
      // when it is readable (a Windows path read from a .properties import can lose its
      // backslashes); otherwise let the driver fetch it. This only happens with TLS disabled,
      // which is limited to the isolated local Docker databases.
      if (readable(mysqlRsaPublicKey))
        props.setProperty("serverRSAPublicKeyFile", mysqlRsaPublicKey);
      else props.setProperty("allowPublicKeyRetrieval", "true");
    }
    return props;
  }

  private static boolean readable(String path) {
    if (path.isBlank()) return false;
    try {
      return java.nio.file.Files.isReadable(java.nio.file.Path.of(path));
    } catch (java.nio.file.InvalidPathException e) {
      return false;
    }
  }

  public boolean testConnection(Map<String, Object> w, String password) throws SQLException {
    try (Connection c = connect(w, password)) {
      return c.isValid(5);
    }
  }

  public Map<String, Boolean> getCapabilities() {
    return Map.of("readOnlyQuery", true, "metadataDiscovery", true);
  }

  public String applySafeLimit(String sql, int rows) {
    return getSqlDialect().applySafeLimit(sql, rows);
  }

  public void configureTimeout(Statement stmt, int seconds) throws SQLException {
    stmt.setQueryTimeout(seconds);
  }

  public String quoteIdentifier(String id) {
    return getSqlDialect().quoteIdentifier(id);
  }

  public String normalizeIdentifier(Connection c, String id, boolean quoted) throws SQLException {
    var m = c.getMetaData();
    if (quoted) return id;
    if (m.storesLowerCaseIdentifiers()) return id.toLowerCase(Locale.ROOT);
    if (m.storesUpperCaseIdentifiers()) return id.toUpperCase(Locale.ROOT);
    return id;
  }

  protected String catalog(Connection c, String schema) throws SQLException {
    return engine().equals("MYSQL") ? schema : c.getCatalog();
  }

  protected String schemaPattern(String schema) {
    return engine().equals("MYSQL") ? null : schema;
  }

  public List<String> discoverSchemas(Connection c) throws SQLException {
    List<String> names = new ArrayList<>();
    if (engine().equals("MYSQL")) {
      try (ResultSet catalogs = c.getMetaData().getCatalogs()) {
        while (catalogs.next()) {
          String name = catalogs.getString("TABLE_CAT");
          if (!Set.of("information_schema", "mysql", "performance_schema", "sys")
              .contains(name.toLowerCase(Locale.ROOT))) {
            names.add(name);
          }
        }
      }
      return names;
    }
    try (ResultSet rs = c.getMetaData().getSchemas()) {
      while (rs.next()) {
        String n = rs.getString("TABLE_SCHEM");
        // System schemas are skipped case-insensitively: SQL Server reports INFORMATION_SCHEMA.
        String lower = n.toLowerCase(Locale.ROOT);
        if (!Set.of("information_schema", "sys", "guest").contains(lower)
            && !lower.startsWith("pg_")
            && !lower.startsWith("db_")) names.add(n);
      }
    }
    return names;
  }

  public List<Map<String, Object>> discoverTables(Connection c, Set<String> requested)
      throws SQLException {
    List<Map<String, Object>> tables = new ArrayList<>();
    var metadata = c.getMetaData();
    for (String schema : discoverSchemas(c)) {
      if (!requested.isEmpty() && !requested.contains(schema)) continue;
      String catalog = catalog(c, schema);
      String schemaPattern = schemaPattern(schema);
      Map<String, String> tableRemarks = new LinkedHashMap<>();
      try (ResultSet rows =
          metadata.getTables(catalog, schemaPattern, "%", new String[] {"TABLE", "VIEW"})) {
        while (rows.next()) {
          if (belongsToSchema(rows, schema)) {
            tableRemarks.put(rows.getString("TABLE_NAME"), rows.getString("REMARKS"));
          }
        }
      }
      if (tableRemarks.isEmpty()) continue;

      var descriptions = NativeMetadataDescriptions.load(c, engine(), schema);
      // JDBC accepts patterns here. Group only exact schema/table matches and keep
      // the driver's ordinal column order within each table.
      Map<String, List<Map<String, Object>>> columnsByTable = new HashMap<>();
      try (ResultSet rows = metadata.getColumns(catalog, schemaPattern, "%", "%")) {
        while (rows.next()) {
          String name = rows.getString("TABLE_NAME");
          if (tableRemarks.containsKey(name) && belongsToSchema(rows, schema)) {
            columnsByTable
                .computeIfAbsent(name, ignored -> new ArrayList<>())
                .add(columnMetadata(rows, name, descriptions));
          }
        }
      }

      for (var table : tableRemarks.entrySet()) {
        String name = table.getKey();
        List<String> pk = new ArrayList<>();
        try (ResultSet keys = metadata.getPrimaryKeys(catalog, schemaPattern, name)) {
          while (keys.next()) pk.add(keys.getString("COLUMN_NAME"));
        }
        String id =
            Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(
                    (schema + "\u0000" + name).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        tables.add(
            Json.obj(
                "tableId",
                id,
                "schema",
                schema,
                "name",
                name,
                "logicalName",
                name,
                "description",
                descriptions.table(name, table.getValue()),
                "grain",
                pk.isEmpty() ? "Physical table/view" : "One row per " + String.join(", ", pk),
                "columns",
                columnsByTable.getOrDefault(name, List.of()),
                "queryable",
                true,
                "category",
                schema,
                "status",
                "PUBLISHED",
                "primaryKey",
                pk,
                "foreignKeys",
                discoverRelationships(c, schema, name)));
      }
    }
    return tables;
  }

  public List<Map<String, Object>> discoverColumns(Connection c, String schema, String table)
      throws SQLException {
    var descriptions = NativeMetadataDescriptions.load(c, engine(), schema);
    List<Map<String, Object>> columns = new ArrayList<>();
    try (ResultSet rows =
        c.getMetaData().getColumns(catalog(c, schema), schemaPattern(schema), table, "%")) {
      while (rows.next()) {
        if (table.equals(rows.getString("TABLE_NAME")) && belongsToSchema(rows, schema)) {
          columns.add(columnMetadata(rows, table, descriptions));
        }
      }
    }
    return columns;
  }

  @Override
  public Optional<String> discoverColumnType(
      Connection c, String schema, String table, String column) throws SQLException {
    try (ResultSet rs =
        c.getMetaData().getColumns(catalog(c, schema), schemaPattern(schema), table, column)) {
      while (rs.next()) {
        // JDBC metadata arguments are patterns. Verify exact names before using a match.
        if (table.equals(rs.getString("TABLE_NAME"))
            && schema.equals(rs.getString(engine().equals("MYSQL") ? "TABLE_CAT" : "TABLE_SCHEM"))
            && column.equals(rs.getString("COLUMN_NAME"))) {
          return Optional.ofNullable(rs.getString("TYPE_NAME"));
        }
      }
    }
    return Optional.empty();
  }

  private boolean belongsToSchema(ResultSet rows, String schema) throws SQLException {
    return schema.equals(rows.getString(engine().equals("MYSQL") ? "TABLE_CAT" : "TABLE_SCHEM"));
  }

  private static Map<String, Object> columnMetadata(
      ResultSet row, String table, NativeMetadataDescriptions descriptions) throws SQLException {
    String column = row.getString("COLUMN_NAME");
    return Json.obj(
        "name",
        column,
        "dataType",
        canonicalType(row.getInt("DATA_TYPE")),
        "nullable",
        row.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls,
        "description",
        descriptions.column(table, column, row.getString("REMARKS")),
        "synonyms",
        List.of());
  }

  public List<Map<String, Object>> discoverRelationships(Connection c, String schema, String table)
      throws SQLException {
    List<Map<String, Object>> rel = new ArrayList<>();
    try (ResultSet rs =
        c.getMetaData().getImportedKeys(catalog(c, schema), schemaPattern(schema), table)) {
      while (rs.next()) {
        String targetSchema =
            engine().equals("MYSQL") ? rs.getString("PKTABLE_CAT") : rs.getString("PKTABLE_SCHEM");
        rel.add(
            Json.obj(
                "from",
                Json.obj(
                    "table",
                    Json.obj("schema", schema, "name", table),
                    "column",
                    rs.getString("FKCOLUMN_NAME")),
                "to",
                Json.obj(
                    "table",
                    Json.obj("schema", targetSchema, "name", rs.getString("PKTABLE_NAME")),
                    "column",
                    rs.getString("PKCOLUMN_NAME")),
                "cardinality",
                "MANY_TO_ONE"));
      }
    }
    return rel;
  }

  public Map<String, Object> executeReadOnlyQuery(
      Map<String, Object> w, String password, String sql, int maxRows, int maxBytes, int timeout)
      throws SQLException {
    return executeBounded(
        w, password, applySafeLimit(sql, maxRows + 1), maxRows, maxBytes, timeout);
  }

  @Override
  public ExecutedQuery executeCompiledQuery(
      Map<String, Object> w, String password, String sql, int maxRows, int maxBytes, int timeout)
      throws SQLException {
    int limit = maxRows + 1;
    // The report compiler produces one SELECT with no pagination. Cap at the same level
    // as ORDER BY for predictable top groups, including on MySQL.
    String bounded =
        engine().equals("SQL_SERVER") ? applySafeLimit(sql, limit) : sql + " LIMIT " + limit;
    return new ExecutedQuery(
        bounded, executeBounded(w, password, bounded, maxRows, maxBytes, timeout));
  }

  private Map<String, Object> executeBounded(
      Map<String, Object> w, String password, String sql, int maxRows, int maxBytes, int timeout)
      throws SQLException {
    try (Connection c = connect(w, password)) {
      c.setReadOnly(true);
      c.setAutoCommit(false);
      try {
        if (engine().equals("POSTGRESQL")) {
          try (Statement config = c.createStatement()) {
            config.execute("SET LOCAL statement_timeout = " + (timeout * 1000));
          }
        }
        try (Statement statement = c.createStatement()) {
          configureTimeout(statement, timeout);
          statement.setMaxRows(maxRows + 1);
          statement.setFetchSize(Math.min(maxRows + 1, 100));
          try (ResultSet rs = statement.executeQuery(sql)) {
            List<Map<String, Object>> columns = new ArrayList<>(), rows = new ArrayList<>();
            var meta = rs.getMetaData();
            Set<String> used = new HashSet<>();
            for (int i = 1; i <= meta.getColumnCount(); i++) {
              String label = meta.getColumnLabel(i), name = label;
              int suffix = 2;
              while (!used.add(name)) name = label + "_" + suffix++;
              String type = canonicalType(meta.getColumnType(i));
              columns.add(
                  Json.obj(
                      "name",
                      name,
                      "label",
                      label,
                      "dataType",
                      type,
                      "semanticRole",
                      Set.of("INTEGER", "BIGINT", "DECIMAL", "FLOAT").contains(type)
                          ? "METRIC"
                          : Set.of("DATE", "TIMESTAMP").contains(type) ? "TIME" : "DIMENSION"));
            }
            int bytes = 0;
            boolean truncated = false;
            while (rs.next()) {
              if (rows.size() == maxRows) {
                truncated = true;
                break;
              }
              Map<String, Object> row = new LinkedHashMap<>();
              for (int i = 1; i <= columns.size(); i++) {
                String type = columns.get(i - 1).get("dataType").toString();
                Object value = rs.getObject(i);
                if (value != null)
                  value =
                      switch (type) {
                        case "DECIMAL" -> rs.getBigDecimal(i).toPlainString();
                        case "BIGINT" -> rs.getString(i);
                        case "BOOLEAN" -> rs.getBoolean(i);
                        case "TIMESTAMP" -> {
                          if (value instanceof OffsetDateTime od) yield od.toInstant().toString();
                          if (value instanceof Timestamp ts)
                            yield ts.toLocalDateTime().toInstant(ZoneOffset.UTC).toString();
                          yield value.toString();
                        }
                        case "DATE" -> rs.getDate(i).toLocalDate().toString();
                        case "FLOAT" -> rs.getDouble(i);
                        case "INTEGER" -> rs.getInt(i);
                        default -> value.toString();
                      };
                row.put(columns.get(i - 1).get("name").toString(), value);
              }
              int n = Json.write(row).getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
              if (bytes + n > maxBytes) {
                truncated = true;
                break;
              }
              bytes += n;
              rows.add(row);
            }
            return Json.obj(
                "columns",
                columns,
                "rows",
                rows,
                "returnedRowCount",
                rows.size(),
                "page",
                1,
                "pageSize",
                Math.min(100, Math.max(20, rows.size())),
                "truncated",
                truncated);
          }
        }
      } finally {
        c.rollback();
      }
    }
  }

  public static String canonicalType(int type) {
    return switch (type) {
      case Types.TINYINT, Types.SMALLINT, Types.INTEGER -> "INTEGER";
      case Types.BIGINT -> "BIGINT";
      case Types.NUMERIC, Types.DECIMAL -> "DECIMAL";
      case Types.FLOAT, Types.DOUBLE, Types.REAL -> "FLOAT";
      case Types.BOOLEAN, Types.BIT -> "BOOLEAN";
      case Types.DATE -> "DATE";
      case Types.TIMESTAMP, Types.TIMESTAMP_WITH_TIMEZONE -> "TIMESTAMP";
      default -> "STRING";
    };
  }
}
