package dev.nla.quality;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.MSSQLServerContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-6.2.1, US-6.2 on the three target engines: six rule types over the same rows with known
 * violations, executed read-only against the whole table, with exact counts and a FAILED run.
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
class DataQualityThreeEngineIntegrationTest {
  @Container @ServiceConnection
  static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:16-alpine");

  @Container static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4");

  @Container
  static MSSQLServerContainer<?> mssql =
      new MSSQLServerContainer<>("mcr.microsoft.com/mssql/server:2022-CU22-ubuntu-22.04")
          .acceptLicense();

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("WAREHOUSE_ALLOWED_HOSTS", () -> String.join(",", pg.getHost(), "localhost"));
    registry.add("TEST_PG_PASSWORD", pg::getPassword);
    registry.add("TEST_MYSQL_PASSWORD", mysql::getPassword);
    registry.add("TEST_MSSQL_PASSWORD", mssql::getPassword);
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  /** Same rows everywhere: one NULL code, two duplicated codes, -5, 'BAD', orphan ref 9. */
  private static final String[] ROWS = {
    "CREATE TABLE sales.customers (id int PRIMARY KEY)",
    "INSERT INTO sales.customers (id) VALUES (1), (2)",
    "CREATE TABLE sales.orders (order_id int PRIMARY KEY, customer_code varchar(10),"
        + " status varchar(10) NOT NULL, amount decimal(10,2), customer_ref int)",
    "INSERT INTO sales.orders (order_id, customer_code, status, amount, customer_ref) VALUES"
        + " (1,'C1','PAID',10.00,1), (2,'C1','NEW',20.00,2), (3,NULL,'PAID',-5.00,9),"
        + " (4,'C2','BAD',30.00,NULL), (5,'C2','PAID',40.00,1)"
  };

  @BeforeAll
  static void seed() throws Exception {
    try (Connection c =
            DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA sales");
      for (String sql : ROWS) s.execute(sql);
    }
    try (Connection c =
            DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE sales");
      for (String sql : ROWS) s.execute(sql);
    }
    try (Connection c =
            DriverManager.getConnection(
                mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE salesdb");
      s.execute("USE salesdb");
      s.execute("EXEC('CREATE SCHEMA sales')");
      for (String sql : ROWS) s.execute(sql);
    }
  }

  private void register(String engine) {
    jdbc.update("DELETE FROM data_quality_rules");
    jdbc.update("DELETE FROM operation_run WHERE kind='DATA_QUALITY'");
    jdbc.update("DELETE FROM resource_access");
    jdbc.update("DELETE FROM query_history");
    jdbc.update("DELETE FROM knowledge_example");
    jdbc.update("DELETE FROM dataset");
    jdbc.update("DELETE FROM warehouse");
    var store = new Store(jdbc);
    var connection =
        switch (engine) {
          case "POSTGRESQL" ->
              Json.obj(
                  "host", pg.getHost(),
                  "port", pg.getMappedPort(5432),
                  "database", pg.getDatabaseName(),
                  "username", pg.getUsername(),
                  "secret", "PG");
          case "MYSQL" ->
              Json.obj(
                  "host", mysql.getHost(),
                  "port", mysql.getMappedPort(3306),
                  "database", "sales",
                  "username", "root",
                  "secret", "MYSQL");
          default ->
              Json.obj(
                  "host", mssql.getHost(),
                  "port", mssql.getMappedPort(1433),
                  "database", "salesdb",
                  "username", mssql.getUsername(),
                  "secret", "MSSQL");
        };
    String secret = Json.str(connection, "secret");
    connection.remove("secret");
    connection.putAll(
        Json.obj(
            "warehouseId", "wh-q",
            "name", "Quality " + engine,
            "engine", engine,
            "defaultSchema", "sales",
            "status", "ACTIVE"));
    store.insertWarehouse(connection, "env:TEST_" + secret + "_PASSWORD");
    store.insertDataset(
        Json.obj(
            "datasetId", "ds-q",
            "warehouseId", "wh-q",
            "name", "Sales",
            "allowedSchemas", List.of("sales"),
            "allowedTables",
                List.of(
                    Json.obj("schema", "sales", "name", "orders"),
                    Json.obj("schema", "sales", "name", "customers")),
            "semanticVersion", "1.0.0",
            "schemaVersion", "test-1",
            "status", "ACTIVE"),
        Json.obj(
            "tables",
            List.of(),
            "metrics",
            List.of(),
            "dimensions",
            List.of(),
            "relationships",
            List.of(),
            "examples",
            List.of(),
            "businessRules",
            List.of(),
            "timezone",
            "UTC",
            "semanticVersion",
            "1.0.0",
            "schemaVersion",
            "test-1"));
    store.grantWarehouseAccess("wh-q", TestJwt.ANALYST_SUB);
  }

  private ResultActions as(String token, MockHttpServletRequestBuilder request, Object body)
      throws Exception {
    request.header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token));
    if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
    return mvc.perform(request);
  }

  private static Map<String, Object> json(ResultActions result) throws Exception {
    return Json.read(result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
  }

  private static Map<String, Object> orders() {
    return Json.obj("schema", "sales", "name", "orders");
  }

  private static Map<String, Object> rule(String id, String type, Object... extra) {
    var rule =
        Json.obj(
            "ruleId", id, "name", "Rule " + id, "type", type, "table", orders(), "enabled", true);
    for (int i = 0; i < extra.length; i += 2) rule.put((String) extra[i], extra[i + 1]);
    return rule;
  }

  private static List<Map<String, Object>> rules() {
    return List.of(
        rule("id_not_null", "NOT_NULL", "column", "order_id"),
        rule("code_not_null", "NOT_NULL", "column", "customer_code"),
        rule("code_unique", "UNIQUE", "column", "customer_code"),
        rule("amount_range", "RANGE", "column", "amount", "min", "0", "max", "100"),
        rule(
            "status_values",
            "ACCEPTED_VALUES",
            "column",
            "status",
            "values",
            List.of("PAID", "NEW")),
        rule("row_count", "ROW_COUNT", "min", "1", "max", "10"),
        rule(
            "customer_ref",
            "REFERENCE",
            "column",
            "customer_ref",
            "referenceTable",
            Json.obj("schema", "sales", "name", "customers"),
            "referenceColumn",
            "id"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void sixRuleTypesReportExactViolations(String engine) throws Exception {
    register(engine);
    String base = "/api/v1/datasets/ds-q/quality";
    as(TestJwt.analyst(), get(base + "/rules"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revision").value("0"))
        .andExpect(jsonPath("$.rules").isEmpty());

    as(TestJwt.admin(), put(base + "/rules"), Json.obj("revision", "0", "rules", rules()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revision").value("1"))
        .andExpect(jsonPath("$.rules.length()").value(7));
    // Stale revision, read-only roles and unknown fields are refused before execution.
    as(TestJwt.admin(), put(base + "/rules"), Json.obj("revision", "0", "rules", rules()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("QUALITY_RULE_CONFLICT"));
    as(TestJwt.analyst(), put(base + "/rules"), Json.obj("revision", "1", "rules", rules()))
        .andExpect(status().isForbidden());
    as(TestJwt.analyst(), post(base + "/runs"), Json.obj()).andExpect(status().isForbidden());
    var foreign = rule("x", "NOT_NULL", "column", "order_id");
    foreign.put("table", Json.obj("schema", "public", "name", "warehouse"));
    as(TestJwt.admin(), put(base + "/rules"), Json.obj("revision", "1", "rules", List.of(foreign)))
        .andExpect(status().is4xxClientError());

    var started =
        json(
            as(TestJwt.admin(), post(base + "/runs"), Json.obj()).andExpect(status().isAccepted()));
    Map<String, Object> run = started;
    for (int i = 0; i < 200 && "RUNNING".equals(run.get("status")); i++) {
      Thread.sleep(100);
      run = json(as(TestJwt.analyst(), get(base + "/runs/" + started.get("runId")), null));
    }
    assertThat(run.get("status")).as(engine).isEqualTo("FAILED");
    assertThat(run.get("consistency")).isEqualTo("PER_CHECK");
    assertThat(run.get("sqlDialect")).isEqualTo(engine);
    Map<String, Map<String, Object>> checks =
        Json.objects(run.get("checks")).stream()
            .collect(Collectors.toMap(c -> (String) c.get("ruleId"), c -> c));
    expect(engine, checks.get("id_not_null"), "PASSED", "5", "0");
    expect(engine, checks.get("code_not_null"), "FAILED", "5", "1");
    expect(engine, checks.get("code_unique"), "FAILED", "4", "2");
    expect(engine, checks.get("amount_range"), "FAILED", "5", "1");
    expect(engine, checks.get("status_values"), "FAILED", "5", "1");
    expect(engine, checks.get("row_count"), "PASSED", "5", "0");
    assertThat(checks.get("row_count").get("observedValue")).isEqualTo("5");
    expect(engine, checks.get("customer_ref"), "FAILED", "4", "1");
    // Results never carry row values.
    assertThat(Json.write(run)).doesNotContain("BAD\"", "C1\"");

    as(TestJwt.analyst(), get(base + "/runs"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].runId").value(started.get("runId")));
  }

  private static void expect(
      String engine, Map<String, Object> check, String status, String checked, String violations) {
    assertThat(check).as(engine).isNotNull();
    assertThat(check.get("status")).as(engine + " " + check.get("ruleId")).isEqualTo(status);
    assertThat(check.get("checkedRows")).as(engine + " " + check.get("ruleId")).isEqualTo(checked);
    assertThat(check.get("violations"))
        .as(engine + " " + check.get("ruleId"))
        .isEqualTo(violations);
  }
}
