package dev.nla.registry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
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
 * T-3.1.2, AC4: the same semantic model is read, validated, saved and version-checked on
 * PostgreSQL, MySQL and SQL Server. Metric formulas are checked with each engine's identifier
 * quoting, so a formula that is valid on one engine is valid on all three.
 */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "NLA_MYSQL_RSA_PUBLIC_KEY=",
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class SemanticModelThreeEngineIntegrationTest {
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
    registry.add("PYTHON_AI_URL", AI::url);
  }

  /** Fake AI service for semantic-assist; Java still checks every draft against live tables. */
  static final FakeAi AI = new FakeAi();

  @AfterAll
  static void stopAi() {
    AI.stop();
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  @BeforeAll
  static void createShopSchemas() throws Exception {
    try (Connection c =
            DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA shop");
      s.execute(
          "CREATE TABLE shop.customer (customer_id integer PRIMARY KEY,"
              + " country varchar(60) NOT NULL)");
      s.execute(
          "CREATE TABLE shop.orders (order_id bigint PRIMARY KEY, customer_id integer NOT NULL"
              + " REFERENCES shop.customer(customer_id), total numeric(10,2))");
      insertSampleRows(s);
    }
    try (Connection c =
            DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE shop");
      s.execute(
          "CREATE TABLE shop.customer (customer_id int PRIMARY KEY,"
              + " country varchar(60) NOT NULL) ENGINE=InnoDB");
      s.execute(
          "CREATE TABLE shop.orders (order_id bigint PRIMARY KEY, customer_id int NOT NULL,"
              + " total decimal(10,2), CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id)"
              + " REFERENCES shop.customer(customer_id)) ENGINE=InnoDB");
      insertSampleRows(s);
    }
    try (Connection c =
            DriverManager.getConnection(
                mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE shopdb");
      s.execute("USE shopdb");
      s.execute("EXEC('CREATE SCHEMA shop')");
      s.execute(
          "CREATE TABLE shop.customer (customer_id int PRIMARY KEY,"
              + " country nvarchar(60) NOT NULL)");
      s.execute(
          "CREATE TABLE shop.orders (order_id bigint PRIMARY KEY, customer_id int NOT NULL"
              + " CONSTRAINT fk_orders_customer REFERENCES shop.customer(customer_id),"
              + " total decimal(10,2))");
      insertSampleRows(s);
    }
  }

  /** Same rows on every engine: VN has two customers and a NULL total, US has one order. */
  private static void insertSampleRows(Statement s) throws Exception {
    s.execute(
        "INSERT INTO shop.customer (customer_id, country) VALUES (1, 'VN'), (2, 'US'), (3, 'VN')");
    s.execute(
        "INSERT INTO shop.orders (order_id, customer_id, total) VALUES"
            + " (10, 1, 100.50), (11, 1, 20.00), (12, 2, 5.25), (13, 3, NULL), (14, 3, 9.75)");
    // Lookup tables without a primary key (T-3.3.1): country_info repeats 'VN',
    // country_code has one row per country, so only the second can be a "one" side.
    s.execute("CREATE TABLE shop.country_info (country varchar(60) NOT NULL, region varchar(60))");
    s.execute(
        "INSERT INTO shop.country_info (country, region) VALUES"
            + " ('VN', 'Asia'), ('VN', 'Southeast Asia'), ('US', 'America')");
    s.execute("CREATE TABLE shop.country_code (country varchar(60) NOT NULL, iso varchar(3))");
    s.execute("INSERT INTO shop.country_code (country, iso) VALUES ('VN', 'VNM'), ('US', 'USA')");
    // Unique when the model is saved; one test adds a duplicate afterwards and removes it again.
    s.execute("CREATE TABLE shop.country_alias (country varchar(60) NOT NULL, alias varchar(20))");
    s.execute(
        "INSERT INTO shop.country_alias (country, alias) VALUES ('VN', 'Viet Nam'), ('US', 'USA')");
  }

  /** Runs one statement directly on the warehouse, outside the application. */
  private static void executeOn(String engine, String sql) throws Exception {
    var connection =
        switch (engine) {
          case "POSTGRESQL" ->
              DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
          case "MYSQL" ->
              DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
          default ->
              DriverManager.getConnection(
                  mssql.getJdbcUrl() + ";databaseName=shopdb",
                  mssql.getUsername(),
                  mssql.getPassword());
        };
    try (connection;
        Statement s = connection.createStatement()) {
      s.execute(sql);
    }
  }

  private static Map<String, Object> connection(String engine) {
    var common =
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
                  pg.getUsername(),
                  "credentialReference",
                  "env:TEST_PG_PASSWORD");
          case "MYSQL" ->
              Json.obj(
                  "host",
                  mysql.getHost(),
                  "port",
                  mysql.getMappedPort(3306),
                  "database",
                  "shop",
                  "username",
                  "root",
                  "credentialReference",
                  "env:TEST_MYSQL_PASSWORD");
          default ->
              Json.obj(
                  "host",
                  mssql.getHost(),
                  "port",
                  mssql.getMappedPort(1433),
                  "database",
                  "shopdb",
                  "username",
                  mssql.getUsername(),
                  "credentialReference",
                  "env:TEST_MSSQL_PASSWORD");
        };
    common.put("name", "Shop semantic " + engine);
    common.put("engine", engine);
    common.put("defaultSchema", "shop");
    return common;
  }

  private ResultActions as(String token, MockHttpServletRequestBuilder request, Object body)
      throws Exception {
    request.header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token));
    if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
    return mvc.perform(request);
  }

  private static Map<String, Object> json(ResultActions result) throws Exception {
    return Json.read(result.andReturn().getResponse().getContentAsString());
  }

  private String registerDataset(String engine) throws Exception {
    return registerDataset(engine, List.of("customer", "orders"));
  }

  private String registerDataset(String engine, List<String> tableNames) throws Exception {
    var warehouse =
        json(
            as(TestJwt.admin(), post("/api/v1/warehouses"), connection(engine))
                .andExpect(status().isCreated()));
    // A new warehouse is INVALID until a successful connection test makes it ACTIVE.
    as(TestJwt.admin(), post("/api/v1/warehouses/" + warehouse.get("warehouseId") + "/test"), null)
        .andExpect(jsonPath("$.reachable").value(true));
    // ANALYST only sees warehouses granted to it; ADMIN sees all.
    jdbc.update(
        "INSERT INTO resource_access(subject,warehouse_id) VALUES (?,?)",
        TestJwt.ANALYST_SUB,
        warehouse.get("warehouseId"));
    var dataset =
        json(
            as(
                    TestJwt.admin(),
                    post("/api/v1/datasets"),
                    Json.obj(
                        "warehouseId",
                        warehouse.get("warehouseId"),
                        "name",
                        "Shop " + engine,
                        "allowedSchemas",
                        List.of("shop"),
                        "allowedTables",
                        tableNames.stream()
                            .map(name -> Json.obj("schema", "shop", "name", name))
                            .toList()))
                .andExpect(status().isCreated()));
    return Json.str(dataset, "datasetId");
  }

  /** The same business definitions on every engine: revenue by customer country. */
  private Map<String, Object> model(String url, String version, String expression)
      throws Exception {
    var model = new LinkedHashMap<>(json(as(TestJwt.admin(), get(url), null)));
    model.put("semanticVersion", version);
    model.put(
        "dimensions",
        List.of(
            Json.obj(
                "name",
                "country",
                "description",
                "Quốc gia của khách hàng",
                "table",
                Json.obj("schema", "shop", "name", "customer"),
                "column",
                "country",
                "dataType",
                "VARCHAR",
                "synonyms",
                List.of("quốc gia"))));
    model.put(
        "metrics",
        List.of(
            Json.obj(
                "name",
                "revenue",
                "description",
                "Tổng doanh thu",
                "expression",
                expression,
                "unit",
                "USD",
                "tableRefs",
                List.of(Json.obj("schema", "shop", "name", "orders")),
                "compatibleDimensions",
                List.of("country"),
                "synonyms",
                List.of("doanh thu"))));
    return model;
  }

  /** Saves the revenue model and returns the dataset's semantic-query URL. */
  private String semanticQueryUrl(String engine) throws Exception {
    String dataset = registerDataset(engine);
    String url = "/api/v1/datasets/" + dataset + "/semantic-model";
    as(TestJwt.admin(), put(url), model(url, "1.0.0", "SUM(shop.orders.total)"))
        .andExpect(status().isOk());
    return "/api/v1/datasets/" + dataset + "/semantic-query";
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void monthlyReportUsesHalfOpenBoundsAndKeepsAdjustmentGrainSeparate(String engine)
      throws Exception {
    executeOn(engine, "ALTER TABLE shop.orders ADD ordered_on date");
    executeOn(
        engine, "UPDATE shop.orders SET ordered_on = '2025-01-01' WHERE order_id IN (10, 11)");
    executeOn(engine, "UPDATE shop.orders SET ordered_on = '2025-01-31' WHERE order_id = 12");
    executeOn(engine, "UPDATE shop.orders SET ordered_on = '2024-12-31' WHERE order_id = 13");
    executeOn(engine, "UPDATE shop.orders SET ordered_on = '2025-02-01' WHERE order_id = 14");
    executeOn(
        engine,
        "CREATE TABLE shop.adjustment (id int PRIMARY KEY, order_id bigint NOT NULL,"
            + " amount decimal(10,2) NOT NULL, FOREIGN KEY (order_id) REFERENCES shop.orders(order_id))");
    executeOn(
        engine,
        "INSERT INTO shop.adjustment (id, order_id, amount) VALUES"
            + " (1, 10, 2.25), (2, 10, 1.25), (3, 14, 5.00)");

    String datasetId = registerDataset(engine, List.of("orders", "customer", "adjustment"));
    String base = "/api/v1/datasets/" + datasetId;
    String semanticUrl = base + "/semantic-model";
    var definitions = model(semanticUrl, "1.0.0", "SUM(shop.orders.total)");
    var dimensions = new java.util.ArrayList<>(Json.objects(definitions.get("dimensions")));
    dimensions.add(
        Json.obj(
            "name",
            "ordered_on",
            "description",
            "Order date",
            "table",
            Json.obj("schema", "shop", "name", "orders"),
            "column",
            "ordered_on",
            "dataType",
            "DATE",
            "synonyms",
            List.of()));
    definitions.put("dimensions", dimensions);
    var metrics = new java.util.ArrayList<>(Json.objects(definitions.get("metrics")));
    metrics.getFirst().put("compatibleDimensions", List.of("country", "ordered_on"));
    metrics.add(
        Json.obj(
            "name",
            "order_count",
            "description",
            "Order count",
            "expression",
            "COUNT(orders.order_id)",
            "unit",
            "count",
            "tableRefs",
            List.of(Json.obj("schema", "shop", "name", "orders")),
            "compatibleDimensions",
            List.of("ordered_on"),
            "synonyms",
            List.of()));
    metrics.add(
        Json.obj(
            "name",
            "refund",
            "description",
            "Refund amount",
            "expression",
            "SUM(adjustment.amount)",
            "unit",
            "USD",
            "tableRefs",
            List.of(Json.obj("schema", "shop", "name", "adjustment")),
            "compatibleDimensions",
            List.of("ordered_on"),
            "synonyms",
            List.of()));
    definitions.put("metrics", metrics);
    var model = json(as(TestJwt.admin(), put(semanticUrl), definitions).andExpect(status().isOk()));
    var body =
        Json.obj(
            "question",
            "Revenue report",
            "metric",
            "revenue",
            "timeDimension",
            "ordered_on",
            "overviewMetrics",
            List.of("order_count"),
            "breakdowns",
            List.of("country"),
            "adjustmentMetrics",
            List.of("refund"),
            "schemaVersion",
            model.get("schemaVersion"),
            "semanticVersion",
            model.get("semanticVersion"),
            "referenceDate",
            "2025-01-20");
    String endpoint = base + "/reports/monthly";
    var report =
        json(
            as(TestJwt.analyst(), post(endpoint), body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("SUCCESS"))
                .andExpect(jsonPath("$.period.startInclusive").value("2025-01-01"))
                .andExpect(jsonPath("$.period.endExclusive").value("2025-02-01"))
                .andExpect(
                    jsonPath("$.sections[0].queries[0].result.rows[0].revenue").value("125.75"))
                .andExpect(
                    jsonPath("$.sections[0].queries[1].result.rows[0].order_count").value("3"))
                .andExpect(jsonPath("$.sections[1].queries[0].result.rows[0].country").value("VN"))
                .andExpect(
                    jsonPath("$.sections[2].queries[0].result.rows[1].ordered_on")
                        .value("2025-01-31"))
                .andExpect(
                    jsonPath("$.sections[2].queries[0].result.columns[0].semanticRole")
                        .value("TIME"))
                .andExpect(jsonPath("$.sections[3].queries[0].result.rows[0].refund").value("3.50"))
                .andExpect(
                    jsonPath("$.sections[3].queries[0].result.columns[0].unit").value("USD")));
    var distribution =
        Json.objects(Json.objects(report.get("sections")).get(1).get("queries")).getFirst();
    assertThat(Json.str(distribution, "executedSql"))
        .contains("ORDER BY")
        .contains(engine.equals("SQL_SERVER") ? "FETCH NEXT 101 ROWS ONLY" : "LIMIT 101");
    as(TestJwt.admin(), get(endpoint + "/" + report.get("reportId")), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.reportId").value(report.get("reportId")));
    var dataset = json(as(TestJwt.admin(), get(base), null).andExpect(status().isOk()));
    jdbc.update(
        "INSERT INTO resource_access(subject,warehouse_id) VALUES (?,?)",
        TestJwt.VIEWER_SUB,
        dataset.get("warehouseId"));
    as(TestJwt.viewer(), post(endpoint), body).andExpect(status().isForbidden());
    as(TestJwt.viewer(), get(endpoint + "/" + report.get("reportId")), null)
        .andExpect(status().isForbidden());

    body.put("referenceDate", "2030-05-01");
    as(TestJwt.analyst(), post(endpoint), body)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"))
        .andExpect(
            jsonPath("$.sections[0].queries[0].result.rows[0].revenue")
                .value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.sections[2].queries[0].result.rows").isEmpty());
    body.put("semanticVersion", "0.0.0");
    as(TestJwt.analyst(), post(endpoint), body)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("REPORT_VERSION_CHANGED"));
  }

  /** AC3 + AC4: the same metric query compiles per dialect and returns the same rows. */
  @Test
  void semanticQueryReturnsTheSameRowsOnEveryEngine() throws Exception {
    var expected =
        List.of(
            Json.obj("country", "US", "revenue", "5.25"),
            Json.obj("country", "VN", "revenue", "130.25"));
    for (String engine : List.of("POSTGRESQL", "MYSQL", "SQL_SERVER")) {
      String url = semanticQueryUrl(engine);

      var query =
          json(
              as(
                      TestJwt.analyst(),
                      post(url),
                      Json.obj("metrics", List.of("revenue"), "dimensions", List.of("country")))
                  .andExpect(status().isCreated())
                  .andExpect(jsonPath("$.status").value("SUCCESS"))
                  .andExpect(jsonPath("$.executionMode").value("SEMANTIC"))
                  .andExpect(jsonPath("$.model").value("semantic-compiler"))
                  .andExpect(jsonPath("$.semanticVersion").value("1.0.0"))
                  .andExpect(jsonPath("$.selectedMetrics[0]").value("revenue")));
      var rows = Json.objects(Json.map(query.get("result")).get("rows"));
      assertThat(rows).as(engine).isEqualTo(expected);
      // T-4.3.2: the chart is derived from the selection and checked against the real types.
      var chart = Json.map(query.get("chart"));
      assertThat(chart.get("type")).as(engine).isEqualTo("bar");
      assertThat(chart.get("x")).as(engine).isEqualTo("country");
      assertThat(Json.objects(chart.get("series")).get(0).get("column"))
          .as(engine)
          .isEqualTo("revenue");
      as(TestJwt.analyst(), post(url), Json.obj("metrics", List.of("revenue")))
          .andExpect(jsonPath("$.chart.type").value("number"))
          .andExpect(jsonPath("$.chart.series[0].column").value("revenue"));
      assertThat(Json.str(query, "generatedSql")).as(engine).contains("GROUP BY");

      as(TestJwt.analyst(), get("/api/v1/query/" + query.get("queryId")), null)
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.executionMode").value("SEMANTIC"));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void semanticQueryFiltersAndRejectsBadSelections(String engine) throws Exception {
    String url = semanticQueryUrl(engine);

    as(
            TestJwt.analyst(),
            post(url),
            Json.obj(
                "metrics",
                List.of("revenue"),
                "dimensions",
                List.of("country"),
                "filters",
                List.of(Json.obj("dimension", "country", "operator", "EQ", "value", "VN"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"))
        .andExpect(jsonPath("$.result.rows.length()").value(1))
        .andExpect(jsonPath("$.result.rows[0].revenue").value("130.25"));

    // A quote inside the value stays data: no row matches, nothing is injected.
    as(
            TestJwt.analyst(),
            post(url),
            Json.obj(
                "metrics",
                List.of("revenue"),
                "dimensions",
                List.of("country"),
                "filters",
                List.of(
                    Json.obj("dimension", "country", "operator", "EQ", "value", "VN' OR '1'='1"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"))
        .andExpect(jsonPath("$.result.rows.length()").value(0));

    as(TestJwt.analyst(), post(url), Json.obj("metrics", List.of("profit")))
        .andExpect(status().isBadRequest());
    as(TestJwt.analyst(), post(url), Json.obj("metrics", List.of()))
        .andExpect(status().isBadRequest());
    as(TestJwt.analyst(), post(url), Json.obj("metrics", List.of("revenue"), "sql", "SELECT 1"))
        .andExpect(status().isBadRequest());
    as(TestJwt.viewer(), post(url), Json.obj("metrics", List.of("revenue")))
        .andExpect(status().isForbidden());
  }

  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void semanticModelBehavesTheSameOnEveryEngine(String engine) throws Exception {
    String url = "/api/v1/datasets/" + registerDataset(engine) + "/semantic-model";

    var initial =
        json(
            as(TestJwt.admin(), get(url), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.semanticVersion").value("0.0.0")));
    assertThat(Json.objects(initial.get("tables")))
        .extracting(t -> t.get("name"))
        .containsExactlyInAnyOrder("customer", "orders");
    assertThat(Json.objects(initial.get("relationships"))).hasSize(1);

    as(TestJwt.admin(), post(url + "/validate"), model(url, "1.0.0", "SUM(orders.total)"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valid").value(true))
        .andExpect(jsonPath("$.diagnostics").isEmpty());

    as(TestJwt.admin(), put(url), model(url, "1.0.0", "SUM(orders.total)"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.semanticVersion").value("1.0.0"))
        .andExpect(jsonPath("$.metrics[0].expression").value("SUM(orders.total)"))
        .andExpect(jsonPath("$.relationships.length()").value(1));

    as(TestJwt.admin(), put(url), model(url, "1.0.0", "SUM(orders.total) / 2"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("SEMANTIC_MODEL_INVALID"));

    as(TestJwt.admin(), put(url), model(url, "1.1.0", "SUM(orders.amount)"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.details.path").value("metrics[0].expression"));

    as(TestJwt.admin(), put(url), model(url, "1.1.0", "COUNT(DISTINCT orders.customer_id)"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.semanticVersion").value("1.1.0"));
  }

  /**
   * A formula written with another engine's identifier quoting fails on save, not at query time.
   */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void formulaMustUseTheWarehouseDialect(String engine) throws Exception {
    String url = "/api/v1/datasets/" + registerDataset(engine) + "/semantic-model";
    String backticks = "SUM(`orders`.`total`)";
    String brackets = "SUM([orders].[total])";

    var mysqlStyle = as(TestJwt.admin(), post(url + "/validate"), model(url, "1.0.0", backticks));
    var sqlServerStyle =
        as(TestJwt.admin(), post(url + "/validate"), model(url, "1.0.0", brackets));

    switch (engine) {
      case "MYSQL" -> {
        mysqlStyle.andExpect(status().isOk());
        sqlServerStyle.andExpect(status().isConflict());
      }
      case "SQL_SERVER" -> {
        mysqlStyle.andExpect(status().isConflict());
        sqlServerStyle.andExpect(status().isOk());
      }
      default -> {
        mysqlStyle.andExpect(status().isConflict());
        sqlServerStyle.andExpect(status().isConflict());
      }
    }
  }

  /** Finished knowledge sync of a dataset (T-4.1.2), waiting for the background run. */
  private Map<String, Object> awaitKnowledgeRun(String dataset) throws Exception {
    for (int i = 0; i < 200; i++) {
      var last = new dev.nla.store.Store(jdbc).latestRun("KNOWLEDGE", dataset);
      if (last != null && !"RUNNING".equals(last.get("status"))) return last;
      Thread.sleep(100);
    }
    throw new AssertionError("knowledge sync did not finish");
  }

  /**
   * T-4.1.2: saving the model syncs the knowledge index, and approved examples must be written in
   * the warehouse's own dialect on every engine.
   */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void knowledgeExamplesUseTheWarehouseDialect(String engine) throws Exception {
    AI.resetKnowledge();
    String dataset = registerDataset(engine);
    String url = "/api/v1/datasets/" + dataset + "/semantic-model";
    as(TestJwt.admin(), put(url), model(url, "1.0.0", "SUM(orders.total)"))
        .andExpect(status().isOk());
    var synced = awaitKnowledgeRun(dataset);
    assertThat(synced.get("trigger")).as(engine).isEqualTo("SEMANTIC_MODEL");
    assertThat(synced.get("status")).as(engine).isEqualTo("SUCCESS");
    assertThat(AI.knowledgeLastBody.get("index")).contains("\"sqlDialect\":\"" + engine + "\"");

    String knowledge = "/api/v1/datasets/" + dataset + "/knowledge";
    var backticks =
        as(
            TestJwt.admin(),
            post(knowledge + "/examples"),
            Json.obj(
                "question", "Quốc gia khách hàng", "sql", "SELECT `country` FROM shop.customer"));
    var brackets =
        as(
            TestJwt.admin(),
            post(knowledge + "/examples"),
            Json.obj(
                "question", "Quốc gia khách hàng", "sql", "SELECT [country] FROM shop.customer"));
    var portable =
        as(
            TestJwt.admin(),
            post(knowledge + "/examples"),
            Json.obj(
                "question",
                "Số đơn theo khách hàng",
                "sql",
                "SELECT customer_id, COUNT(*) AS orders FROM shop.orders GROUP BY customer_id"));
    portable
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.example.sqlDialect").value(engine))
        .andExpect(jsonPath("$.indexed").value(true));
    switch (engine) {
      case "MYSQL" -> {
        backticks.andExpect(status().isCreated());
        brackets.andExpect(status().isUnprocessableEntity());
      }
      case "SQL_SERVER" -> {
        backticks.andExpect(status().isUnprocessableEntity());
        brackets.andExpect(status().isCreated());
      }
      default -> {
        backticks.andExpect(status().isUnprocessableEntity());
        brackets.andExpect(status().isUnprocessableEntity());
      }
    }

    int approved = engine.equals("POSTGRESQL") ? 1 : 2;
    as(TestJwt.admin(), post(knowledge + "/reindex"), null).andExpect(status().isAccepted());
    var manual = awaitKnowledgeRun(dataset);
    assertThat(manual.get("status")).as(engine).isEqualTo("SUCCESS");
    assertThat(manual.get("rememberedCount")).as(engine).isEqualTo(approved);
    as(TestJwt.analyst(), get(knowledge), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("READY"))
        .andExpect(jsonPath("$.approvedExampleCount").value(approved));
  }

  private static Map<String, Object> endpoint(String table, String column) {
    return Json.obj("table", Json.obj("schema", "shop", "name", table), "column", column);
  }

  /**
   * Revenue model on a dataset that also has the lookup tables: adds one dimension on lookupTable
   * and the declared relationship (if any) between customer.country and that table.
   */
  private Map<String, Object> lookupModel(
      String url, String lookupTable, String lookupColumn, Map<String, Object> relationship)
      throws Exception {
    var model = model(url, "1.0.0", "SUM(orders.total)");
    var dimensions = new java.util.ArrayList<>(Json.objects(model.get("dimensions")));
    dimensions.add(
        Json.obj(
            "name",
            lookupColumn,
            "table",
            Json.obj("schema", "shop", "name", lookupTable),
            "column",
            lookupColumn));
    model.put("dimensions", dimensions);
    var metric = new LinkedHashMap<>(Json.objects(model.get("metrics")).getFirst());
    metric.put("compatibleDimensions", List.of("country", lookupColumn));
    model.put("metrics", List.of(metric));
    model.put("relationships", relationship == null ? List.of() : List.of(relationship));
    return model;
  }

  private static final List<String> LOOKUP_TABLES =
      List.of("customer", "orders", "country_info", "country_code");

  /** T-3.3.1 AC1: a declared "one" side with duplicated values is rejected on every engine. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void duplicatedOneSideIsRejected(String engine) throws Exception {
    String url = "/api/v1/datasets/" + registerDataset(engine, LOOKUP_TABLES) + "/semantic-model";

    var manyToOne =
        lookupModel(
            url,
            "country_info",
            "region",
            Json.obj(
                "from",
                endpoint("customer", "country"),
                "to",
                endpoint("country_info", "country"),
                "cardinality",
                "MANY_TO_ONE"));
    as(TestJwt.admin(), put(url), manyToOne)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("SEMANTIC_MODEL_INVALID"))
        .andExpect(jsonPath("$.error.details.path").value("relationships[0].to.column"));
    as(TestJwt.admin(), post(url + "/validate"), manyToOne)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.details.path").value("relationships[0].to.column"));

    // The same mistake written from the other direction is caught on the "from" side.
    var oneToMany =
        lookupModel(
            url,
            "country_info",
            "region",
            Json.obj(
                "from",
                endpoint("country_info", "country"),
                "to",
                endpoint("customer", "country"),
                "cardinality",
                "ONE_TO_MANY"));
    as(TestJwt.admin(), put(url), oneToMany)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.details.path").value("relationships[0].from.column"));

    // Nothing was saved.
    as(TestJwt.admin(), get(url), null).andExpect(jsonPath("$.semanticVersion").value("0.0.0"));
  }

  /** A unique column without a key is proven by the scan, saved, and joined at query time. */
  @Test
  void uniqueColumnWithoutKeyIsProvenAndGivesTheSameRowsOnEveryEngine() throws Exception {
    var expected =
        List.of(
            Json.obj("iso", "USA", "revenue", "5.25"), Json.obj("iso", "VNM", "revenue", "130.25"));
    for (String engine : List.of("POSTGRESQL", "MYSQL", "SQL_SERVER")) {
      String dataset = registerDataset(engine, LOOKUP_TABLES);
      String url = "/api/v1/datasets/" + dataset + "/semantic-model";
      var model =
          lookupModel(
              url,
              "country_code",
              "iso",
              Json.obj(
                  "from",
                  endpoint("customer", "country"),
                  "to",
                  endpoint("country_code", "country"),
                  "cardinality",
                  "MANY_TO_ONE"));
      as(TestJwt.admin(), put(url), model).andExpect(status().isOk());

      var query =
          json(
              as(
                      TestJwt.analyst(),
                      post("/api/v1/datasets/" + dataset + "/semantic-query"),
                      Json.obj("metrics", List.of("revenue"), "dimensions", List.of("iso")))
                  .andExpect(status().isCreated())
                  .andExpect(jsonPath("$.status").value("SUCCESS")));
      assertThat(Json.objects(Json.map(query.get("result")).get("rows")))
          .as(engine)
          .isEqualTo(expected);
    }
  }

  /** A compatible dimension with no safe join path is rejected when saving, not at query time. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void compatibleDimensionWithoutJoinPathIsRejected(String engine) throws Exception {
    String url = "/api/v1/datasets/" + registerDataset(engine, LOOKUP_TABLES) + "/semantic-model";

    as(TestJwt.admin(), put(url), lookupModel(url, "country_code", "iso", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("SEMANTIC_MODEL_INVALID"))
        .andExpect(jsonPath("$.error.details.path").value("metrics[0].compatibleDimensions"));
  }

  /**
   * A key that was unique when the model was saved but later got a duplicate must stop the semantic
   * query instead of silently doubling revenue (T-3.3.1, re-check at query time).
   */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void keyThatBecameDuplicatedStopsTheQuery(String engine) throws Exception {
    String dataset = registerDataset(engine, List.of("customer", "orders", "country_alias"));
    String url = "/api/v1/datasets/" + dataset + "/semantic-model";
    var model =
        lookupModel(
            url,
            "country_alias",
            "alias",
            Json.obj(
                "from",
                endpoint("customer", "country"),
                "to",
                endpoint("country_alias", "country"),
                "cardinality",
                "MANY_TO_ONE"));
    as(TestJwt.admin(), put(url), model).andExpect(status().isOk());
    String query = "/api/v1/datasets/" + dataset + "/semantic-query";
    var byAlias = Json.obj("metrics", List.of("revenue"), "dimensions", List.of("alias"));
    as(TestJwt.analyst(), post(query), byAlias)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.result.rows.length()").value(2));

    executeOn(engine, "INSERT INTO shop.country_alias (country, alias) VALUES ('VN', 'Vietnam')");
    try {
      as(TestJwt.analyst(), post(query), byAlias)
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.error.code").value("SEMANTIC_MODEL_INVALID"));
      // A query that does not join through that table still runs.
      as(TestJwt.analyst(), post(query), Json.obj("metrics", List.of("revenue")))
          .andExpect(status().isCreated())
          .andExpect(jsonPath("$.status").value("SUCCESS"));
    } finally {
      executeOn(engine, "DELETE FROM shop.country_alias WHERE alias = 'Vietnam'");
    }
  }

  /**
   * T-3.2.2 on every engine (DoD 3): the dialect sent to the AI matches the warehouse, a draft with
   * real columns is NEW, a made-up column is INVALID, and nothing is saved.
   */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void semanticAssistChecksDraftsOnEveryEngine(String engine) throws Exception {
    String dataset = registerDataset(engine);
    AI.useEnvironmentProvider();
    AI.assistStatus.set(200);
    AI.assistBody.set(
        Json.write(
            Json.obj(
                "model",
                "qwen2.5-coder:7b",
                "metrics",
                List.of(
                    Json.obj(
                        "name",
                        "revenue",
                        "description",
                        "Tổng doanh thu",
                        "expression",
                        "SUM(orders.total)",
                        "unit",
                        "",
                        "tableRefs",
                        List.of(Json.obj("schema", "shop", "name", "orders")),
                        "compatibleDimensions",
                        List.of("country"),
                        "synonyms",
                        List.of()),
                    Json.obj(
                        "name",
                        "profit",
                        "description",
                        "Lợi nhuận",
                        "expression",
                        "SUM(orders.profit)",
                        "unit",
                        "",
                        "tableRefs",
                        List.of(Json.obj("schema", "shop", "name", "orders")),
                        "compatibleDimensions",
                        List.of(),
                        "synonyms",
                        List.of())),
                "dimensions",
                List.of(
                    Json.obj(
                        "name",
                        "country",
                        "description",
                        "Quốc gia",
                        "table",
                        Json.obj("schema", "shop", "name", "customer"),
                        "column",
                        "country",
                        "dataType",
                        "VARCHAR",
                        "synonyms",
                        List.of())),
                "businessRules",
                List.of(),
                "warnings",
                List.of())));

    var preview =
        json(
            as(
                    TestJwt.admin(),
                    post("/api/v1/datasets/" + dataset + "/semantic-assist"),
                    Json.obj())
                .andExpect(status().isOk()));

    assertThat(Json.read(AI.lastAssistRequest.get()).get("sqlDialect")).isEqualTo(engine);
    assertThat(Json.objects(preview.get("metrics")))
        .as(engine)
        .extracting(m -> m.get("status"))
        .containsExactly("NEW", "INVALID");
    assertThat(Json.objects(preview.get("dimensions")))
        .as(engine)
        .extracting(d -> d.get("status"))
        .containsExactly("NEW");
    as(TestJwt.admin(), get("/api/v1/datasets/" + dataset + "/semantic-model"), null)
        .andExpect(jsonPath("$.metrics").isEmpty());
  }
}
