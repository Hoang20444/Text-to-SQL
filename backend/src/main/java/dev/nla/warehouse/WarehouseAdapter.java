package dev.nla.warehouse;

import dev.nla.warehouse.dialect.SqlDialect;
import java.sql.*;
import java.util.*;

public interface WarehouseAdapter {
  String engine();

  SqlDialect getSqlDialect();

  Map<String, Boolean> getCapabilities();

  Connection connect(Map<String, Object> warehouse, String password) throws SQLException;

  /** Writer connection for SQL import and file ingestion (T-5.2.1). */
  Connection connectForWrite(Map<String, Object> warehouse, String password) throws SQLException;

  boolean testConnection(Map<String, Object> warehouse, String password) throws SQLException;

  List<String> discoverSchemas(Connection connection) throws SQLException;

  /** An empty schema set discovers all visible non-system schemas. */
  List<Map<String, Object>> discoverTables(Connection connection, Set<String> schemas)
      throws SQLException;

  List<Map<String, Object>> discoverColumns(Connection connection, String schema, String table)
      throws SQLException;

  /** Physical JDBC type name of a column selected from authorized metadata. */
  Optional<String> discoverColumnType(
      Connection connection, String schema, String table, String column) throws SQLException;

  List<Map<String, Object>> discoverRelationships(
      Connection connection, String schema, String table) throws SQLException;

  /** Runs one validated SELECT on a read-only connection, bounded by rows, bytes and time. */
  Map<String, Object> executeReadOnlyQuery(
      Map<String, Object> warehouse,
      String password,
      String sql,
      int rows,
      int bytes,
      int timeoutSeconds)
      throws SQLException;

  record ExecutedQuery(String sql, Map<String, Object> result) {}

  /** Runs a compiler-owned SELECT with a single top-level row cap and returns the SQL sent. */
  ExecutedQuery executeCompiledQuery(
      Map<String, Object> warehouse,
      String password,
      String sql,
      int rows,
      int bytes,
      int timeoutSeconds)
      throws SQLException;

  String applySafeLimit(String sql, int maxRows);

  void configureTimeout(Statement statement, int seconds) throws SQLException;

  String quoteIdentifier(String identifier);

  String normalizeIdentifier(Connection connection, String identifier, boolean quoted)
      throws SQLException;
}
