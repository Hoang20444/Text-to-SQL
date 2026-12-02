package dev.nla.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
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
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-7.2.1 and T-7.3.1 on a real PostgreSQL warehouse: the audit trail is searchable and ADMIN-only,
 * query history filters and reports version drift, and operations monitoring probes every service
 * and warehouse.
 */
@SpringBootTest(
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN,
      "TEST_WH_READER_PASSWORD=reader-secret-123",
      "FILE_SERVICE_URL=",
      "FILE_SERVICE_TOKEN="
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class OperationsIntegrationTest {
  @Container @ServiceConnection
  static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16-alpine");

  static final FakeAi AI = new FakeAi();

  @DynamicPropertySource
  static void ai(DynamicPropertyRegistry registry) {
    registry.add("PYTHON_AI_URL", AI::url);
    registry.add("WAREHOUSE_ALLOWED_HOSTS", () -> db.getHost());
  }

  @AfterAll
  static void stopAi() {
    AI.stop();
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  @BeforeEach
  void seed() {
    jdbc.execute(
        """
        CREATE SCHEMA IF NOT EXISTS sales;
        CREATE TABLE IF NOT EXISTS sales.orders (
          order_id bigint PRIMARY KEY, country varchar(50) NOT NULL,
          amount numeric(10,2) NOT NULL, placed_at timestamp NOT NULL,
          is_paid boolean NOT NULL, score double precision);
        INSERT INTO sales.orders VALUES
          (1,'VN',100.00,'2026-01-01 07:00:00',true,1.5),
          (2,'VN',200.00,'2026-01-02 07:00:00',false,NULL),
          (3,'US',50.25,'2026-01-03 07:00:00',true,2.0),
          (4,'US',49.75,'2026-01-04 07:00:00',true,2.5),
          (5,'JP',10.00,'2026-01-05 07:00:00',false,3.0)
        ON CONFLICT DO NOTHING;
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wh_reader') THEN
            CREATE ROLE wh_reader LOGIN PASSWORD 'reader-secret-123';
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA sales TO wh_reader;
        GRANT SELECT ON sales.orders TO wh_reader;
        """);
    jdbc.update("DELETE FROM resource_access");
    jdbc.update("DELETE FROM query_history");
    jdbc.update("DELETE FROM dataset");
    jdbc.update("DELETE FROM warehouse");
    var store = new Store(jdbc);
    for (String id : List.of("pg", "other")) {
      store.insertWarehouse(
          Json.obj(
              "warehouseId",
              "wh-test-" + id,
              "name",
              "Test " + id,
              "engine",
              "POSTGRESQL",
              "host",
              db.getHost(),
              "port",
              db.getMappedPort(5432),
              "database",
              db.getDatabaseName(),
              "defaultSchema",
              "sales",
              "username",
              "wh_reader",
              "status",
              "ACTIVE"),
          "env:TEST_WH_READER_PASSWORD");
      store.insertDataset(
          Json.obj(
              "datasetId",
              "ds-test-" + id,
              "warehouseId",
              "wh-test-" + id,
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
    store.grantWarehouseAccess("wh-test-pg", TestJwt.ANALYST_SUB);
    store.grantWarehouseAccess("wh-test-pg", TestJwt.VIEWER_SUB);
    AI.answer(
        "SELECT country, SUM(amount) AS total_amount FROM sales.orders"
            + " GROUP BY country ORDER BY country");
  }

  private ResultActions ask(String token, Map<String, Object> body) throws Exception {
    return mvc.perform(
        post("/api/v1/query")
            .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token))
            .contentType(MediaType.APPLICATION_JSON)
            .content(Json.write(body)));
  }

  private static Map<String, Object> question(String suffix) {
    return Json.obj(
        "warehouseId",
        "wh-test-" + suffix,
        "datasetId",
        "ds-test-" + suffix,
        "question",
        "Doanh thu theo quốc gia?",
        "mode",
        "DETERMINISTIC");
  }

  private String askFor(String token) throws Exception {
    return Json.str(
        Json.read(ask(token, question("pg")).andReturn().getResponse().getContentAsString()),
        "queryId");
  }

  @Test
  void auditTrailIsSearchableAndAdminOnly() throws Exception {
    String queryId = askFor(TestJwt.analyst());
    mvc.perform(
            get("/api/v1/audit/events?search=" + queryId)
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
        .andExpect(jsonPath("$.items[0].action").value("QUERY_SUCCESS"))
        .andExpect(jsonPath("$.items[0].resourceId").value(queryId));
    mvc.perform(
            get("/api/v1/audit/events")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(status().isForbidden());
  }

  @Test
  void historyFiltersByStatusAndShowsVersionDrift() throws Exception {
    String ok = askFor(TestJwt.analyst());
    AI.answer("DELETE FROM sales.orders");
    askFor(TestJwt.analyst());
    mvc.perform(
            get("/api/v1/query/history?status=REJECTED")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].status").value("REJECTED"));
    mvc.perform(
            get("/api/v1/query/history?status=SUCCESS")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].queryId").value(ok))
        .andExpect(jsonPath("$.items[0].versionDrift.semanticChanged").value(false));

    // The semantic model moves on: old history says so instead of looking current.
    jdbc.update(
        "UPDATE dataset SET document = jsonb_set(document, '{semanticVersion}', '\"2.0.0\"')"
            + " WHERE id = 'ds-test-pg'");
    mvc.perform(
            get("/api/v1/query/" + ok)
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(jsonPath("$.versionDrift.semanticChanged").value(true))
        .andExpect(jsonPath("$.versionDrift.schemaChanged").value(false))
        .andExpect(jsonPath("$.versionDrift.currentSemanticVersion").value("2.0.0"));
    mvc.perform(
            get("/api/v1/query/history?status=SUCCESS")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(jsonPath("$.items[0].versionDrift.semanticChanged").value(true));
  }

  @Test
  void operationsMonitoringProbesServicesAndWarehouses() throws Exception {
    askFor(TestJwt.analyst());
    mvc.perform(
            get("/api/v1/monitoring/operations")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.services[?(@.id=='java')].status").value(contains("UP")))
        .andExpect(
            jsonPath("$.services[?(@.id=='parser')].status").value(contains("NOT_CONFIGURED")))
        .andExpect(jsonPath("$.services[?(@.id=='ai')]").isNotEmpty())
        .andExpect(jsonPath("$.warehouses[?(@.id=='wh-test-pg')].status").value(contains("UP")))
        .andExpect(jsonPath("$.events").isArray());
    mvc.perform(
            get("/api/v1/monitoring/summary")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.queryVolume").value(1));
    mvc.perform(
            get("/api/v1/monitoring/operations")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.viewer())))
        .andExpect(status().isForbidden());
    // Probes never leak connection secrets.
    String body =
        mvc.perform(
                get("/api/v1/monitoring/operations")
                    .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(body).doesNotContain("reader-secret-123", FakeAi.TOKEN);
  }

  /** T-7.1.2: packaged suites are offered and run only when every oracle fits the dataset. */
  @Test
  void evaluationOffersAndRunsOnlyCompatibleSuites() throws Exception {
    var all =
        Json.read(
            mvc.perform(
                    get("/api/v1/evaluation/test-suites")
                        .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    var suites = Json.objects(all.get("items"));
    assertThat(suites).isNotEmpty();
    String suiteId = Json.str(suites.getFirst(), "suiteId");
    // The sales dataset has none of the Chinook tables the packaged oracles use.
    mvc.perform(
            get("/api/v1/evaluation/test-suites?datasetId=ds-test-pg")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(0));
    var run =
        Json.obj(
            "warehouseId",
            "wh-test-pg",
            "datasetId",
            "ds-test-pg",
            "suiteId",
            suiteId,
            "mode",
            "API");
    mvc.perform(
            post("/api/v1/evaluation/run")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(run)))
        .andExpect(status().is4xxClientError());
    run.put("mode", "MAGIC");
    mvc.perform(
            post("/api/v1/evaluation/run")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(run)))
        .andExpect(status().isBadRequest());
    mvc.perform(
            get("/api/v1/evaluation/runs")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst())))
        .andExpect(status().isForbidden());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM operation_run WHERE kind='EVALUATION'", Integer.class))
        .isZero();
  }
}
