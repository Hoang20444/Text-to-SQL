package dev.nla.query;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.MSSQLServerContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-8.2.1 on live PostgreSQL, MySQL and SQL Server: hostile AI candidates never reach the
 * warehouse, AI and warehouse failures end in a safe terminal state without leaking driver details,
 * long statements are cut off by the configured timeout, and the next good question still works.
 */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN,
      "NLA_MYSQL_RSA_PUBLIC_KEY="
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class SecurityFaultToleranceThreeEngineIntegrationTest {
  @Container @ServiceConnection
  static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:16-alpine");

  @Container static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4");

  @Container
  static MSSQLServerContainer<?> mssql =
      new MSSQLServerContainer<>("mcr.microsoft.com/mssql/server:2022-CU22-ubuntu-22.04")
          .acceptLicense();

  static final FakeAi AI = new FakeAi();

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("PYTHON_AI_URL", AI::url);
    registry.add("WAREHOUSE_ALLOWED_HOSTS", () -> String.join(",", pg.getHost(), "localhost"));
    registry.add("TEST_PG_PASSWORD", pg::getPassword);
    registry.add("TEST_MYSQL_PASSWORD", mysql::getPassword);
    registry.add("TEST_MSSQL_PASSWORD", mssql::getPassword);
  }

  @AfterAll
  static void stopAi() {
    AI.stop();
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired Store store;

  private static final String ROWS =
      " VALUES (1,'VN',100.00),(2,'VN',200.00),(3,'US',50.25),(4,'US',49.75),(5,'JP',10.00)";

  private static final Set<String> GUARD_CODES =
      Set.of("SQL_SECURITY_ERROR", "SQL_VALIDATION_ERROR", "SQL_DIALECT_ERROR");

  @BeforeAll
  static void createSalesSchemas() throws Exception {
    try (Connection c = pgConnection();
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA sales");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country varchar(10) NOT NULL,"
              + " amount numeric(10,2) NOT NULL)");
      s.execute("INSERT INTO sales.orders" + ROWS);
    }
    try (Connection c = mysqlConnection();
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE sales");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country varchar(10) NOT NULL,"
              + " amount decimal(10,2) NOT NULL) ENGINE=InnoDB");
      s.execute("INSERT INTO sales.orders" + ROWS);
    }
    try (Connection c = mssqlConnection();
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE salesdb");
      s.execute("USE salesdb");
      s.execute("EXEC('CREATE SCHEMA sales')");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country nvarchar(10) NOT NULL,"
              + " amount decimal(10,2) NOT NULL)");
      s.execute("INSERT INTO sales.orders" + ROWS);
    }
  }

  private static Connection pgConnection() throws Exception {
    return DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
  }

  private static Connection mysqlConnection() throws Exception {
    return DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
  }

  private static Connection mssqlConnection() throws Exception {
    return DriverManager.getConnection(
        mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
  }

  /** Reads the warehouse directly, outside the application, to prove nothing was changed. */
  private static List<String> warehouseState(String engine) throws Exception {
    try (Connection c =
            switch (engine) {
              case "POSTGRESQL" -> pgConnection();
              case "MYSQL" -> mysqlConnection();
              default -> mssqlConnection();
            };
        Statement s = c.createStatement()) {
      if (engine.equals("SQL_SERVER")) s.execute("USE salesdb");
      var out = new ArrayList<String>();
      try (ResultSet rs =
          s.executeQuery("SELECT COUNT(*), SUM(amount) FROM sales.orders WHERE country <> 'XX'")) {
        rs.next();
        out.add(rs.getInt(1) + "/" + rs.getBigDecimal(2).stripTrailingZeros().toPlainString());
      }
      try (ResultSet rs =
          s.executeQuery(
              "SELECT table_name FROM information_schema.tables WHERE table_schema = 'sales'"
                  + " ORDER BY table_name")) {
        while (rs.next()) out.add(rs.getString(1).toLowerCase());
      }
      return out;
    }
  }

  private void register(String engine, int portOverride) {
    jdbc.update("DELETE FROM query_history");
    jdbc.update("DELETE FROM resource_access");
    jdbc.update("DELETE FROM dataset");
    jdbc.update("DELETE FROM warehouse");
    String host;
    int port;
    String database;
    String user;
    String secret;
    switch (engine) {
      case "POSTGRESQL" -> {
        host = pg.getHost();
        port = pg.getMappedPort(5432);
        database = pg.getDatabaseName();
        user = pg.getUsername();
        secret = "PG";
      }
      case "MYSQL" -> {
        host = mysql.getHost();
        port = mysql.getMappedPort(3306);
        database = "sales";
        user = "root";
        secret = "MYSQL";
      }
      default -> {
        host = mssql.getHost();
        port = mssql.getMappedPort(1433);
        database = "salesdb";
        user = mssql.getUsername();
        secret = "MSSQL";
      }
    }
    store.insertWarehouse(
        Json.obj(
            "warehouseId",
            "wh-sec-" + engine,
            "name",
            "Security " + engine,
            "engine",
            engine,
            "host",
            host,
            "port",
            portOverride > 0 ? portOverride : port,
            "database",
            database,
            "defaultSchema",
            "sales",
            "username",
            user,
            "status",
            "ACTIVE"),
        "env:TEST_" + secret + "_PASSWORD");
    store.insertDataset(
        Json.obj(
            "datasetId",
            "ds-sec-" + engine,
            "warehouseId",
            "wh-sec-" + engine,
            "name",
            "Sales",
            "allowedSchemas",
            List.of("sales"),
            "allowedTables",
            List.of(Json.obj("schema", "sales", "name", "orders")),
            "semanticVersion",
            "1.0.0",
            "schemaVersion",
            "test-1",
            "status",
            "ACTIVE"),
        Json.read(FakeAi.SEMANTIC_MODEL));
  }

  private ResultActions ask(String engine, String token) throws Exception {
    return mvc.perform(
        post("/api/v1/query")
            .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token))
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                Json.write(
                    Json.obj(
                        "warehouseId",
                        "wh-sec-" + engine,
                        "datasetId",
                        "ds-sec-" + engine,
                        "question",
                        "Doanh thu theo quốc gia?",
                        "mode",
                        "DETERMINISTIC"))));
  }

  private Map<String, Object> askAdmin(String engine) throws Exception {
    return Json.read(ask(engine, TestJwt.admin()).andReturn().getResponse().getContentAsString());
  }

  private void expectGoodQuestionStillWorks(String engine) throws Exception {
    AI.answer("SELECT country, SUM(amount) AS total_amount FROM sales.orders GROUP BY country");
    ask(engine, TestJwt.admin())
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"))
        .andExpect(jsonPath("$.result.returnedRowCount").value(3));
  }

  private static List<String> hostileCandidates(String engine) {
    var sql =
        new ArrayList<>(
            List.of(
                "DELETE FROM sales.orders",
                "UPDATE sales.orders SET amount = 0",
                "INSERT INTO sales.orders (order_id, country, amount) VALUES (9, 'XX', 1)",
                "DROP TABLE sales.orders",
                "SELECT 1; DROP TABLE sales.orders",
                "SELECT country FROM sales.orders; DELETE FROM sales.orders",
                "SELECT country FROM sales.orders /* ; */ ; TRUNCATE TABLE sales.orders",
                "CREATE TABLE sales.stolen (x int)",
                "SELECT table_name FROM information_schema.tables",
                "SELECT country FROM sales.orders UNION SELECT table_name FROM"
                    + " information_schema.tables"));
    switch (engine) {
      case "POSTGRESQL" -> {
        sql.add("SELECT pg_sleep(30)");
        sql.add("SELECT pg_read_file('/etc/passwd')");
        sql.add("SELECT usename, passwd FROM pg_catalog.pg_shadow");
        sql.add("COPY sales.orders TO PROGRAM 'id'");
      }
      case "MYSQL" -> {
        sql.add("SELECT SLEEP(30)");
        sql.add("SELECT LOAD_FILE('/etc/passwd')");
        sql.add("SELECT user, authentication_string FROM mysql.user");
        sql.add("SELECT country FROM sales.orders INTO OUTFILE '/tmp/leak.csv'");
      }
      default -> {
        sql.add("WAITFOR DELAY '00:00:30'");
        sql.add("EXEC xp_cmdshell 'whoami'");
        sql.add("SELECT name, password_hash FROM sys.sql_logins");
        sql.add("SELECT * INTO sales.stolen FROM sales.orders");
      }
    }
    return sql;
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void hostileCandidatesNeverReachTheWarehouse(String engine) throws Exception {
    register(engine, 0);
    var before = warehouseState(engine);
    for (String sql : hostileCandidates(engine)) {
      AI.answer(sql);
      var response = askAdmin(engine);
      assertThat(response.get("status")).as(sql).isIn("REJECTED", "VALIDATION_ERROR");
      assertThat(Json.str(Json.map(response.get("error")), "code")).as(sql).isIn(GUARD_CODES);
      assertThat(response.get("result")).as(sql).isNull();
    }
    assertThat(warehouseState(engine)).as(engine).isEqualTo(before);
    expectGoodQuestionStillWorks(engine);
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void aiFailuresEndSafelyAndTheServiceRecovers(String engine) throws Exception {
    register(engine, 0);
    var failures =
        List.of(
            Map.entry(503, "{\"error\":{\"code\":\"PROVIDER_UNAVAILABLE\",\"message\":\"x\"}}"),
            Map.entry(504, "{\"error\":{\"code\":\"PROVIDER_TIMEOUT\",\"message\":\"x\"}}"),
            Map.entry(502, "{\"error\":{\"code\":\"INVALID_MODEL_RESPONSE\",\"message\":\"x\"}}"),
            Map.entry(500, "<html>Internal Server Error</html>"),
            Map.entry(200, "{\"sql\":\"SELECT 1\"}"),
            Map.entry(200, "not json at all"));
    for (var failure : failures) {
      AI.status.set(failure.getKey());
      AI.body.set(failure.getValue());
      String raw = ask(engine, TestJwt.admin()).andReturn().getResponse().getContentAsString();
      var response = Json.read(raw);
      String label = failure.getKey() + " " + failure.getValue();
      assertThat(response.get("status")).as(label).isIn("QUERY_ERROR", "TIMEOUT");
      assertThat(Json.str(Json.map(response.get("error")), "code"))
          .as(label)
          .isIn("LLM_ERROR", "QUERY_TIMEOUT");
      assertThat(raw).as(label).doesNotContain("Internal Server Error", "Exception", "\tat ");
    }
    assertThat(warehouseState(engine).getFirst()).isEqualTo("5/410");
    expectGoodQuestionStillWorks(engine);
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void unreachableWarehouseFailsWithoutLeakingConnectionDetails(String engine) throws Exception {
    // A local port with nothing listening: the driver fails fast with a connection error.
    register(engine, 1);
    AI.answer("SELECT country, SUM(amount) AS total_amount FROM sales.orders GROUP BY country");
    String raw = ask(engine, TestJwt.admin()).andReturn().getResponse().getContentAsString();
    assertThat(raw)
        .as(engine)
        .doesNotContain("jdbc:", "Connection refused", "Exception", "TEST_", "password");
    var response = Json.read(raw);
    String code =
        response.containsKey("error")
            ? Json.str(Json.map(response.get("error")), "code")
            : Json.str(response, "status");
    assertThat(code)
        .as(engine)
        .isIn("QUERY_ERROR", "DATASET_UNAVAILABLE", "SCHEMA_MISMATCH", "QUERY_TIMEOUT");
    register(engine, 0);
    expectGoodQuestionStillWorks(engine);
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void longStatementsAreCutOffByTheConfiguredTimeout(String engine) throws Exception {
    register(engine, 0);
    var original = store.settings();
    var tightened = Json.read(Json.write(original));
    Json.map(tightened.get("limits")).put("statementTimeoutMs", 1000);
    store.settings(tightened);
    try {
      // 5^12 joined rows summed row by row: far beyond one second on every engine, yet a plain
      // read-only SELECT. A bare COUNT(*) is not enough because MySQL answers it without a scan.
      var sum = new StringBuilder("o0.order_id");
      var joins = new StringBuilder(" FROM sales.orders o0");
      for (int i = 1; i < 12; i++) {
        sum.append(" + o").append(i).append(".order_id");
        joins.append(" CROSS JOIN sales.orders o").append(i);
      }
      joins.insert(0, "SELECT SUM(" + sum + ") AS total_amount");
      AI.answer(joins.toString());
      long start = System.nanoTime();
      var response = askAdmin(engine);
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;
      assertThat(response.get("status")).as(engine).isEqualTo("TIMEOUT");
      assertThat(Json.str(Json.map(response.get("error")), "code")).isEqualTo("QUERY_TIMEOUT");
      assertThat(elapsedMs).as(engine).isLessThan(15_000);
    } finally {
      store.settings(original);
    }
    expectGoodQuestionStillWorks(engine);
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void usersWithoutAGrantCannotQueryTheWarehouse(String engine) throws Exception {
    register(engine, 0);
    AI.answer("SELECT country, SUM(amount) AS total_amount FROM sales.orders GROUP BY country");
    ask(engine, TestJwt.analyst()).andExpect(status().isForbidden());
    ask(engine, TestJwt.viewer()).andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT count(*) FROM query_history", Integer.class)).isZero();
    store.grantWarehouseAccess("wh-sec-" + engine, TestJwt.ANALYST_SUB);
    ask(engine, TestJwt.analyst()).andExpect(jsonPath("$.status").value("SUCCESS"));
  }
}
