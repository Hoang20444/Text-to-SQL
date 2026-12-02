package dev.nla.ingestion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-5.2.1, US-5.2 AC1/AC2/AC4: an ADMIN registers an ingestion source from a registered dataset,
 * previews it through the read-only reader and checks the four target tables with the separate
 * ingestion writer before the source is saved.
 */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN,
      "TEST_READER_PASSWORD=reader-secret-123",
      "TEST_INGEST_PASSWORD=ingest-secret-123"
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class IngestionSourceIntegrationTest {
  @Container @ServiceConnection
  static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16-alpine");

  @DynamicPropertySource
  static void hosts(DynamicPropertyRegistry registry) {
    registry.add("WAREHOUSE_ALLOWED_HOSTS", () -> db.getHost());
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  @BeforeEach
  void seed() {
    jdbc.execute(
        """
        CREATE SCHEMA IF NOT EXISTS sales;
        CREATE TABLE IF NOT EXISTS sales.orders (
          order_id integer PRIMARY KEY, country varchar(60) NOT NULL, amount numeric(10,2));
        INSERT INTO sales.orders VALUES (1,'VN',10.50),(2,'US',NULL),(3,'VN',7.25)
          ON CONFLICT DO NOTHING;
        CREATE SCHEMA IF NOT EXISTS pipeline;
        CREATE TABLE IF NOT EXISTS pipeline.raw_orders (order_id integer, country varchar(60), amount numeric(10,2));
        CREATE TABLE IF NOT EXISTS pipeline.stage_orders (order_id integer, country varchar(60), amount numeric(10,2));
        CREATE TABLE IF NOT EXISTS pipeline.wh_orders (order_id integer, country varchar(60), amount numeric(10,2));
        CREATE TABLE IF NOT EXISTS pipeline.mart_orders (order_id integer, country varchar(60), amount numeric(10,2));
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wh_reader') THEN
            CREATE ROLE wh_reader LOGIN PASSWORD 'reader-secret-123';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nla_ingestor') THEN
            CREATE ROLE nla_ingestor LOGIN PASSWORD 'ingest-secret-123';
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA sales, pipeline TO wh_reader;
        GRANT SELECT ON ALL TABLES IN SCHEMA sales TO wh_reader;
        GRANT SELECT ON ALL TABLES IN SCHEMA pipeline TO wh_reader;
        GRANT USAGE ON SCHEMA pipeline TO nla_ingestor;
        GRANT SELECT, INSERT, DELETE ON ALL TABLES IN SCHEMA pipeline TO nla_ingestor;
        """);
    jdbc.update("DELETE FROM ingestion_source");
    jdbc.update("DELETE FROM resource_access");
    jdbc.update("DELETE FROM query_history");
    jdbc.update("DELETE FROM knowledge_example");
    jdbc.update("DELETE FROM dataset");
    jdbc.update("DELETE FROM warehouse");
    var store = new Store(jdbc);
    store.insertWarehouse(
        Json.obj(
            "warehouseId", "wh-pipe",
            "name", "Pipeline",
            "engine", "POSTGRESQL",
            "host", db.getHost(),
            "port", db.getMappedPort(5432),
            "database", db.getDatabaseName(),
            "defaultSchema", "sales",
            "username", "wh_reader",
            "status", "ACTIVE"),
        "env:TEST_READER_PASSWORD");
    store.updateIngestionWriter("wh-pipe", "nla_ingestor", "env:TEST_INGEST_PASSWORD");
    dataset(store, "ds-source", List.of("sales"), List.of(table("sales", "orders")));
    dataset(
        store,
        "ds-target",
        List.of("pipeline"),
        List.of(
            table("pipeline", "raw_orders"),
            table("pipeline", "stage_orders"),
            table("pipeline", "wh_orders"),
            table("pipeline", "mart_orders")));
    store.grantWarehouseAccess("wh-pipe", TestJwt.ANALYST_SUB);
  }

  private static Map<String, Object> table(String schema, String name) {
    return Json.obj("schema", schema, "name", name);
  }

  private static void dataset(
      Store store, String id, List<String> schemas, List<Map<String, Object>> tables) {
    store.insertDataset(
        Json.obj(
            "datasetId",
            id,
            "warehouseId",
            "wh-pipe",
            "name",
            id,
            "allowedSchemas",
            schemas,
            "allowedTables",
            tables,
            "semanticVersion",
            "1.0.0",
            "schemaVersion",
            "test-1",
            "status",
            "ACTIVE"),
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

  private static Map<String, Object> source() {
    return Json.obj(
        "name",
        "Đơn hàng bán lẻ",
        "warehouseId",
        "wh-pipe",
        "datasetId",
        "ds-target",
        "sourceWarehouseId",
        "wh-pipe",
        "sourceDatasetId",
        "ds-source",
        "readSql",
        "SELECT order_id, country, amount FROM sales.orders",
        "raw",
        table("pipeline", "raw_orders"),
        "stage",
        table("pipeline", "stage_orders"),
        "warehouse",
        table("pipeline", "wh_orders"),
        "mart",
        table("pipeline", "mart_orders"),
        "columns",
        List.of("order_id", "country", "amount"),
        "requiredColumns",
        List.of("order_id", "country"),
        "columnTypes",
        Json.obj("order_id", "INTEGER", "country", "STRING", "amount", "DECIMAL"),
        "maxStringLengths",
        Json.obj("country", 60),
        "maxRows",
        1000,
        "maxBytes",
        1048576,
        "timeoutSeconds",
        15);
  }

  @Test
  void adminPreviewsChecksAndRegistersASource() throws Exception {
    as(
            TestJwt.admin(),
            post("/api/v1/warehouse/ingestion/sources/preview"),
            Json.obj(
                "sourceWarehouseId", "wh-pipe",
                "sourceDatasetId", "ds-source",
                "readSql", "SELECT order_id, country, amount FROM sales.orders ORDER BY order_id"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.sourceEngine").value("POSTGRESQL"))
        .andExpect(jsonPath("$.rows.length()").value(3))
        .andExpect(jsonPath("$.columnTypes.amount").value("DECIMAL"));

    as(
            TestJwt.admin(),
            get(
                "/api/v1/warehouse/ingestion/sources/targets?warehouseId=wh-pipe&datasetId=ds-target"),
            null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(4));

    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/validate"), source())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.reachable").value(true))
        .andExpect(jsonPath("$.rowCount").value(3))
        .andExpect(jsonPath("$.targetEngine").value("POSTGRESQL"));

    String body =
        as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources"), source())
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.sourceId").value(org.hamcrest.Matchers.startsWith("src-")))
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    String sourceId = Json.str(Json.read(body), "sourceId");
    // Secrets are never part of a source.
    assertThat(body).doesNotContain("ingest-secret-123", "TEST_INGEST_PASSWORD");

    as(TestJwt.analyst(), get("/api/v1/warehouse/ingestion/sources"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].sourceId").value(sourceId));
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/" + sourceId + "/test"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.reachable").value(true))
        .andExpect(jsonPath("$.targets.length()").value(4));
    as(
            TestJwt.admin(),
            patch("/api/v1/warehouse/ingestion/sources/" + sourceId),
            Json.obj("name", "Đơn hàng đã đổi tên"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Đơn hàng đã đổi tên"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_event WHERE action LIKE 'INGESTION_SOURCE_%'",
                Integer.class))
        .isGreaterThanOrEqualTo(2);
  }

  @Test
  void unsafeQueriesWrongTargetsAndOtherRolesAreRejected() throws Exception {
    var unsafe = source();
    unsafe.put("readSql", "DELETE FROM sales.orders");
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/validate"), unsafe)
        .andExpect(status().is4xxClientError());

    var outside = source();
    outside.put("readSql", "SELECT id FROM public.warehouse");
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources"), outside)
        .andExpect(status().is4xxClientError());

    var missingTable = source();
    missingTable.put("mart", table("pipeline", "missing_orders"));
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/validate"), missingTable)
        .andExpect(status().is4xxClientError());

    var mismatch = source();
    mismatch.put(
        "columnTypes", Json.obj("order_id", "DATE", "country", "STRING", "amount", "DECIMAL"));
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/validate"), mismatch)
        .andExpect(status().isBadRequest());

    as(TestJwt.analyst(), post("/api/v1/warehouse/ingestion/sources"), source())
        .andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT count(*) FROM ingestion_source", Integer.class))
        .isZero();
    assertThat(jdbc.queryForObject("SELECT count(*) FROM sales.orders", Integer.class))
        .isEqualTo(3);
  }

  /** US-5.2 AC2: without an ingestion writer the check says so instead of using the reader. */
  @Test
  void missingIngestionWriterIsReportedClearly() throws Exception {
    new Store(jdbc).updateIngestionWriter("wh-pipe", null, null);
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources/validate"), source())
        .andExpect(status().is4xxClientError())
        .andExpect(jsonPath("$.error.message").isNotEmpty());
  }

  private String createSource() throws Exception {
    String body =
        as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/sources"), source())
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    return Json.str(Json.read(body), "sourceId");
  }

  private int count(String table) {
    return jdbc.queryForObject("SELECT count(*) FROM pipeline." + table, Integer.class);
  }

  /** T-6.1.2: one run fills the four layers in one transaction and is idempotent per key. */
  @Test
  void runCopiesTheSourceThroughFourLayers() throws Exception {
    jdbc.execute(
        "TRUNCATE pipeline.raw_orders, pipeline.stage_orders, pipeline.wh_orders, pipeline.mart_orders");
    String sourceId = createSource();
    var request =
        Json.obj(
            "warehouseId", "wh-pipe",
            "datasetId", "ds-target",
            "sourceId", sourceId,
            "idempotencyKey", "run-1");
    String body =
        as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/run"), request)
            .andExpect(status().isAccepted())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    var run = Json.read(body);
    assertThat(run.get("status")).isEqualTo("SUCCESS");
    assertThat(((Number) run.get("rowsWritten")).intValue()).isEqualTo(3);
    assertThat(Json.objects(run.get("steps")))
        .extracting(s -> s.get("stage") + ":" + s.get("status"))
        .containsExactly("RAW:SUCCESS", "STAGING:SUCCESS", "WAREHOUSE:SUCCESS", "MART:SUCCESS");
    for (String table : List.of("raw_orders", "stage_orders", "wh_orders", "mart_orders"))
      assertThat(count(table)).as(table).isEqualTo(3);

    // The same key and payload returns the same run instead of loading twice.
    as(TestJwt.admin(), post("/api/v1/warehouse/ingestion/run"), request)
        .andExpect(jsonPath("$.runId").value(run.get("runId")));
    assertThat(count("mart_orders")).isEqualTo(3);
    as(TestJwt.analyst(), get("/api/v1/warehouse/ingestion/runs"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].runId").value(run.get("runId")));
    as(TestJwt.analyst(), get("/api/v1/warehouse/ingestion/runs/" + run.get("runId")), null)
        .andExpect(status().isOk());
    as(TestJwt.analyst(), post("/api/v1/warehouse/ingestion/run"), request)
        .andExpect(status().isForbidden());
  }

  /** A failure in the last layer rolls back every layer: no partial pipeline output. */
  @Test
  void failedLayerRollsBackTheWholeRun() throws Exception {
    jdbc.execute(
        "TRUNCATE pipeline.raw_orders, pipeline.stage_orders, pipeline.wh_orders, pipeline.mart_orders");
    String sourceId = createSource();
    jdbc.execute("REVOKE INSERT ON pipeline.mart_orders FROM nla_ingestor");
    try {
      String body =
          as(
                  TestJwt.admin(),
                  post("/api/v1/warehouse/ingestion/run"),
                  Json.obj(
                      "warehouseId", "wh-pipe",
                      "datasetId", "ds-target",
                      "sourceId", sourceId,
                      "idempotencyKey", "run-fail"))
              .andReturn()
              .getResponse()
              .getContentAsString(StandardCharsets.UTF_8);
      var run = Json.read(body);
      assertThat(run.get("status")).isEqualTo("FAILED");
      assertThat(body).doesNotContain("permission denied", "PSQLException", "ingest-secret");
      for (String table : List.of("raw_orders", "stage_orders", "wh_orders", "mart_orders"))
        assertThat(count(table)).as(table).isZero();
      assertThat(Json.objects(run.get("steps")))
          .extracting(s -> s.get("status"))
          .contains("ROLLED_BACK");
    } finally {
      jdbc.execute("GRANT INSERT ON pipeline.mart_orders TO nla_ingestor");
    }
  }
}
