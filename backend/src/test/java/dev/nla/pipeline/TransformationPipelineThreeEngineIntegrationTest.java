package dev.nla.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.MSSQLServerContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-6.1.2, US-6.1 on the three target engines: a transformation pipeline compiled by the AI service
 * is previewed, then run RAW → STAGING → WAREHOUSE → MART by the separate processing account (the
 * ingestion writer) and registered as a dataset.
 */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN,
      "NLA_MYSQL_RSA_PUBLIC_KEY=",
      "TEST_WRITER_PASSWORD=" + TransformationPipelineThreeEngineIntegrationTest.WRITER_PASSWORD
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class TransformationPipelineThreeEngineIntegrationTest {
  static final String WRITER_PASSWORD = "Writer#Pass123";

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

  private static final String ROWS =
      " (order_id, country, amount) VALUES (1,'VN',100.00),(2,'VN',200.00),(3,'US',50.25),"
          + "(4,'US',NULL)";

  @BeforeAll
  static void provision() throws Exception {
    try (Connection c =
            DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA sales");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country varchar(10), amount decimal(10,2))");
      s.execute("INSERT INTO sales.orders" + ROWS);
      s.execute("CREATE SCHEMA nla_out");
      s.execute("CREATE ROLE nla_writer LOGIN PASSWORD '" + WRITER_PASSWORD + "'");
      s.execute("GRANT USAGE, CREATE ON SCHEMA nla_out TO nla_writer");
    }
    try (Connection c =
            DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE sales");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country varchar(10), amount decimal(10,2))");
      s.execute("INSERT INTO sales.orders" + ROWS);
      s.execute("CREATE DATABASE nla_out");
      s.execute("CREATE USER 'nla_writer'@'%' IDENTIFIED BY '" + WRITER_PASSWORD + "'");
      s.execute("GRANT ALL PRIVILEGES ON nla_out.* TO 'nla_writer'@'%'");
    }
    try (Connection c =
            DriverManager.getConnection(
                mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE salesdb");
      s.execute("USE salesdb");
      s.execute("EXEC('CREATE SCHEMA sales')");
      s.execute(
          "CREATE TABLE sales.orders (order_id int PRIMARY KEY, country nvarchar(10), amount decimal(10,2))");
      s.execute("INSERT INTO sales.orders" + ROWS);
      s.execute("EXEC('CREATE SCHEMA nla_out')");
      s.execute(
          "CREATE LOGIN nla_writer WITH PASSWORD = '" + WRITER_PASSWORD + "', CHECK_POLICY = OFF");
      s.execute("CREATE USER nla_writer FOR LOGIN nla_writer");
      s.execute("GRANT CREATE TABLE TO nla_writer");
      s.execute("GRANT ALTER, SELECT, INSERT, DELETE, REFERENCES ON SCHEMA::nla_out TO nla_writer");
    }
  }

  private static Connection admin(String engine) throws Exception {
    return switch (engine) {
      case "POSTGRESQL" ->
          DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
      case "MYSQL" -> DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
      default ->
          DriverManager.getConnection(
              mssql.getJdbcUrl() + ";databaseName=salesdb",
              mssql.getUsername(),
              mssql.getPassword());
    };
  }

  private static String table(String engine, String name) {
    return switch (engine) {
      case "MYSQL" -> "`nla_out`.`" + name + "`";
      case "SQL_SERVER" -> "[nla_out].[" + name + "]";
      default -> "\"nla_out\".\"" + name + "\"";
    };
  }

  private void register(String engine) {
    jdbc.update("DELETE FROM transformation_request");
    jdbc.update("DELETE FROM transformation_target_claim");
    jdbc.update("DELETE FROM transformation_pipeline");
    jdbc.update("DELETE FROM resource_access");
    jdbc.update("DELETE FROM query_history");
    jdbc.update("DELETE FROM knowledge_example");
    jdbc.update("DELETE FROM data_quality_rules");
    jdbc.update("DELETE FROM dataset");
    jdbc.update("DELETE FROM warehouse");
    var store = new Store(jdbc);
    var w =
        switch (engine) {
          case "POSTGRESQL" ->
              Json.obj(
                  "host",
                  pg.getHost(),
                  "port",
                  pg.getMappedPort(5432),
                  "database",
                  pg.getDatabaseName(),
                  "username",
                  pg.getUsername());
          case "MYSQL" ->
              Json.obj(
                  "host",
                  mysql.getHost(),
                  "port",
                  mysql.getMappedPort(3306),
                  "database",
                  "sales",
                  "username",
                  "root");
          default ->
              Json.obj(
                  "host",
                  mssql.getHost(),
                  "port",
                  mssql.getMappedPort(1433),
                  "database",
                  "salesdb",
                  "username",
                  mssql.getUsername());
        };
    w.putAll(
        Json.obj(
            "warehouseId", "wh-tf",
            "name", "Transform " + engine,
            "engine", engine,
            "defaultSchema", "sales",
            "status", "ACTIVE"));
    String secret = engine.equals("POSTGRESQL") ? "PG" : engine.equals("MYSQL") ? "MYSQL" : "MSSQL";
    store.insertWarehouse(w, "env:TEST_" + secret + "_PASSWORD");
    store.updateIngestionWriter("wh-tf", "nla_writer", "env:TEST_WRITER_PASSWORD");
    store.insertDataset(
        Json.obj(
            "datasetId", "ds-tf",
            "warehouseId", "wh-tf",
            "name", "Sales",
            "allowedSchemas", List.of("sales"),
            "allowedTables", List.of(Json.obj("schema", "sales", "name", "orders")),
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

  private static Map<String, Object> column(String name, String expression) {
    return Json.obj("name", name, "expression", expression);
  }

  private static Map<String, Object> pipeline(String target) {
    var copy =
        List.of(
            column("order_id", "order_id"),
            column("country", "country"),
            column("amount", "amount"));
    return new LinkedHashMap<>(
        Json.obj(
            "name", "Doanh thu theo quốc gia",
            "sourceWarehouseId", "wh-tf",
            "sourceDatasetId", "ds-tf",
            "sourceTable", Json.obj("schema", "sales", "name", "orders"),
            "targetWarehouseId", "wh-tf",
            "targetSchema", "nla_out",
            "targetTable", target,
            "datasetName", "Doanh thu theo quốc gia",
            "stages",
                Json.obj(
                    "staging", Json.obj("columns", copy),
                    "warehouse", Json.obj("columns", copy, "filter", "amount IS NOT NULL"),
                    "mart",
                        Json.obj(
                            "columns",
                                List.of(
                                    column("country", "country"), column("revenue", "SUM(amount)")),
                            "groupBy", List.of("country")))));
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void pipelineRunsFourLayersAndRegistersADataset(String engine) throws Exception {
    register(engine);
    String target = "revenue_" + engine.toLowerCase();

    var namespaces =
        json(
            as(
                    TestJwt.admin(),
                    get("/api/v1/pipelines/targets").param("warehouseId", "wh-tf"),
                    null)
                .andExpect(status().isOk()));
    assertThat(((List<?>) namespaces.get("namespaces")).stream().map(Object::toString).toList())
        .contains("nla_out");
    as(TestJwt.analyst(), get("/api/v1/pipelines/targets").param("warehouseId", "wh-tf"), null)
        .andExpect(status().isForbidden());

    var previewed =
        as(TestJwt.admin(), post("/api/v1/pipelines/preview"), pipeline(target))
            .andReturn()
            .getResponse();
    assertThat(previewed.getStatus())
        .as(previewed.getContentAsString(StandardCharsets.UTF_8))
        .isEqualTo(200);
    assertThat(AI.lastTransformRequest.get()).contains("\"sqlDialect\":\"" + engine + "\"");

    var created =
        json(
            as(TestJwt.admin(), post("/api/v1/pipelines"), pipeline(target))
                .andExpect(status().isOk()));
    String pipelineId = Json.str(created, "pipelineId");
    assertThat(pipelineId).isNotBlank();
    as(
            TestJwt.analyst(),
            post("/api/v1/pipelines/" + pipelineId + "/run"),
            Json.obj("idempotencyKey", "k"))
        .andExpect(status().isForbidden());

    var started =
        json(
            as(
                    TestJwt.admin(),
                    post("/api/v1/pipelines/" + pipelineId + "/run"),
                    Json.obj("idempotencyKey", "run-" + engine))
                .andExpect(status().isAccepted()));
    Map<String, Object> run = started;
    for (int i = 0; i < 300 && "RUNNING".equals(run.get("status")); i++) {
      Thread.sleep(100);
      run = json(as(TestJwt.admin(), get("/api/v1/pipelines/runs/" + started.get("runId")), null));
    }
    assertThat(run.get("status")).as(engine + " " + run.get("error")).isEqualTo("SUCCESS");
    assertThat(Json.objects(run.get("stages")))
        .extracting(s -> s.get("name") + ":" + s.get("status"))
        .containsExactly("RAW:SUCCESS", "STAGING:SUCCESS", "WAREHOUSE:SUCCESS", "MART:SUCCESS");
    for (var stage : Json.objects(run.get("stages"))) {
      assertThat(java.time.Instant.parse(Json.str(stage, "completedAt")))
          .isAfterOrEqualTo(java.time.Instant.parse(Json.str(stage, "startedAt")));
    }
    assertThat(Json.str(run, "datasetId")).as(engine).isNotBlank();

    try (Connection c = admin(engine);
        Statement s = c.createStatement();
        ResultSet rs =
            s.executeQuery(
                "SELECT country, revenue FROM "
                    + table(engine, target + "_mart")
                    + " ORDER BY country")) {
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).as(engine).isEqualTo("US");
      assertThat(rs.getBigDecimal(2)).as(engine).isEqualByComparingTo(new BigDecimal("50.25"));
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).as(engine).isEqualTo("VN");
      assertThat(rs.getBigDecimal(2)).as(engine).isEqualByComparingTo(new BigDecimal("300.00"));
      assertThat(rs.next()).isFalse();
    }

    // An expression the compiler refuses is reported, not executed.
    var bad = pipeline(target + "_bad");
    Json.map(Json.map(bad.get("stages")).get("mart")).put("filter", "1=1; DROP TABLE sales.orders");
    as(TestJwt.admin(), post("/api/v1/pipelines/preview"), bad)
        .andExpect(status().is4xxClientError());
    try (Connection c = admin(engine);
        Statement s = c.createStatement();
        ResultSet rs =
            s.executeQuery(
                "SELECT count(*) FROM "
                    + (engine.equals("MYSQL") ? "`sales`.`orders`" : "sales.orders"))) {
      assertThat(rs.next()).isTrue();
      assertThat(rs.getInt(1)).isEqualTo(4);
    }
  }
}
