package dev.nla.warehouse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import dev.nla.common.Json;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.containers.JdbcDatabaseContainer;
import org.testcontainers.containers.MSSQLServerContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** T-2.1.1: exact physical identity and one column discovery call per populated schema. */
@Testcontainers
class DiscoveryThreeEngineIntegrationTest {
  @Container static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:16-alpine");
  @Container static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4");

  @Container
  static MSSQLServerContainer<?> mssql =
      new MSSQLServerContainer<>("mcr.microsoft.com/mssql/server:2022-CU22-ubuntu-22.04")
          .acceptLicense();

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void discoveryBatchesColumnsWithoutMixingPatternMatches(String engine) throws Exception {
    JdbcDatabaseContainer<?> database =
        switch (engine) {
          case "POSTGRESQL" -> pg;
          case "MYSQL" -> mysql;
          default -> mssql;
        };
    WarehouseAdapter adapter =
        switch (engine) {
          case "POSTGRESQL" -> new PostgreSqlWarehouseAdapter(false);
          case "MYSQL" -> new MySqlWarehouseAdapter(false);
          default -> new SqlServerWarehouseAdapter(false);
        };
    boolean isMySql = engine.equals("MYSQL");
    try (var physical =
        DriverManager.getConnection(
            database.getJdbcUrl(),
            isMySql ? "root" : database.getUsername(),
            database.getPassword())) {
      try (var statement = physical.createStatement()) {
        statement.execute("CREATE SCHEMA sales_q");
        statement.execute("CREATE SCHEMA salesxq");
        statement.execute("CREATE TABLE sales_q.order_log (id INT PRIMARY KEY, net DECIMAL(9,2))");
        statement.execute("CREATE TABLE sales_q.orderxlog (label VARCHAR(20))");
        statement.execute("CREATE TABLE salesxq.order_log (alternate INT)");
        statement.execute("CREATE TABLE salesxq.hidden_table (secret_code INT)");
        statement.execute(
            "CREATE VIEW sales_q.summary_view AS SELECT id, net FROM sales_q.order_log");
      }

      DatabaseMetaData metadata = mock(DatabaseMetaData.class, delegatesTo(physical.getMetaData()));
      Connection observed = mock(Connection.class, delegatesTo(physical));
      doReturn(metadata).when(observed).getMetaData();

      var tables = adapter.discoverTables(observed, Set.of("sales_q"));

      assertThat(tables)
          .extracting(table -> Json.str(table, "name"))
          .containsExactlyInAnyOrder("order_log", "orderxlog", "summary_view");
      assertThat(columns(table(tables, "order_log"))).containsExactly("id", "net");
      assertThat(columns(table(tables, "orderxlog"))).containsExactly("label");
      assertThat(columns(table(tables, "summary_view"))).containsExactly("id", "net");
      assertThat(table(tables, "order_log").get("primaryKey")).isEqualTo(List.of("id"));
      verify(metadata).getColumns(any(), any(), eq("%"), eq("%"));
      verify(metadata).getColumns(any(), any(), any(), any());

      assertThat(adapter.discoverColumns(physical, "sales_q", "order_log"))
          .extracting(column -> Json.str(column, "name"))
          .containsExactly("id", "net");
    }
  }

  private static Map<String, Object> table(List<Map<String, Object>> tables, String name) {
    return tables.stream()
        .filter(table -> name.equals(Json.str(table, "name")))
        .findFirst()
        .orElseThrow();
  }

  private static List<String> columns(Map<String, Object> table) {
    return Json.objects(table.get("columns")).stream()
        .map(column -> Json.str(column, "name"))
        .toList();
  }
}
