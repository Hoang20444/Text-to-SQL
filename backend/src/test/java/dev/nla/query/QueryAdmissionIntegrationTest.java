package dev.nla.query;

import static org.assertj.core.api.Assertions.assertThat;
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
 * T-6.3.1 on a real PostgreSQL warehouse with one admitted query: a second question while the first
 * waits for the AI is refused with 429 QUERY_BUSY before history exists, and the permit comes back
 * after success and after failure.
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
      "NLA_QUERY_MAX_CONCURRENT=1"
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class QueryAdmissionIntegrationTest {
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

  private int historyCount() {
    return jdbc.queryForObject("SELECT count(*) FROM query_history", Integer.class);
  }

  @org.junit.jupiter.api.AfterEach
  void openGate() {
    var gate = AI.answerGate.getAndSet(null);
    if (gate != null) gate.countDown();
  }

  @Test
  void secondQuestionIsRefusedWhileTheOnlyPermitIsTaken() throws Exception {
    var gate = new java.util.concurrent.CountDownLatch(1);
    AI.answerStarted = new java.util.concurrent.CountDownLatch(1);
    AI.answerGate.set(gate);
    var first =
        java.util.concurrent.CompletableFuture.supplyAsync(
            () -> {
              try {
                return ask(TestJwt.analyst(), question("pg")).andReturn().getResponse();
              } catch (Exception e) {
                throw new IllegalStateException(e);
              }
            });
    assertThat(AI.answerStarted.await(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
    int before = historyCount();

    ask(TestJwt.admin(), question("pg"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.error.code").value("QUERY_BUSY"))
        .andExpect(jsonPath("$.error.retryable").value(true));
    mvc.perform(
            post("/api/v1/datasets/ds-test-pg/semantic-query")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.analyst()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    Json.write(
                        Json.obj(
                            "metrics", List.of("total_amount"), "dimensions", List.of("country")))))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.error.code").value("QUERY_BUSY"));
    assertThat(historyCount()).isEqualTo(before);

    AI.answerGate.set(null);
    gate.countDown();
    var response = first.get(30, java.util.concurrent.TimeUnit.SECONDS);
    assertThat(response.getStatus()).isEqualTo(201);
    assertThat(Json.read(response.getContentAsString()).get("status")).isEqualTo("SUCCESS");

    ask(TestJwt.analyst(), question("pg"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"));
  }

  @Test
  void permitComesBackAfterAFailedQuery() throws Exception {
    AI.answer("SELECT country, SUM(amount) / 0 AS ratio FROM sales.orders GROUP BY country");
    ask(TestJwt.analyst(), question("pg")).andExpect(jsonPath("$.status").value("QUERY_ERROR"));
    AI.status.set(500);
    ask(TestJwt.analyst(), question("pg")).andExpect(jsonPath("$.status").value("QUERY_ERROR"));
    AI.answer(
        "SELECT country, SUM(amount) AS total_amount FROM sales.orders GROUP BY country ORDER BY country");
    ask(TestJwt.analyst(), question("pg"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("SUCCESS"));
  }
}
