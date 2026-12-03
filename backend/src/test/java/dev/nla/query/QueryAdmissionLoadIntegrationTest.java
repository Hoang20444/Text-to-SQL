package dev.nla.query;

import static org.assertj.core.api.Assertions.assertThat;

import dev.nla.common.Json;
import dev.nla.store.Store;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * T-6.3.1 under load: 20 questions arrive at the same moment over real HTTP while the AI is slow.
 * With the default limit of 8, exactly 8 are admitted and 12 are refused at once with 429
 * QUERY_BUSY (no history row, no warehouse connection). When the AI answers, the 8 finish, every
 * permit and warehouse connection is released, and a new round of 8 is admitted again.
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
      "spring.config.import=",
      "nla.local-bootstrap=false",
      "nla.warehouse-tls=false",
      "OIDC_ISSUER_URI=" + TestJwt.ISSUER,
      "OIDC_AUDIENCE=" + TestJwt.AUDIENCE,
      "PYTHON_AI_TOKEN=" + FakeAi.TOKEN,
      "TEST_WH_READER_PASSWORD=reader-secret-123",
      "NLA_QUERY_MAX_CONCURRENT=8"
    })
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class QueryAdmissionLoadIntegrationTest {
  private static final int CALLERS = 20;
  private static final int LIMIT = 8;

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

  @LocalServerPort int port;
  @Autowired JdbcTemplate jdbc;
  @Autowired QueryAdmission admission;

  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private final ExecutorService callers = Executors.newFixedThreadPool(CALLERS);

  @BeforeEach
  void seed() {
    jdbc.execute(
        """
        CREATE SCHEMA IF NOT EXISTS sales;
        CREATE TABLE IF NOT EXISTS sales.orders (
          order_id bigint PRIMARY KEY, country varchar(50) NOT NULL,
          amount numeric(10,2) NOT NULL);
        INSERT INTO sales.orders VALUES (1,'VN',100.00),(2,'US',50.25),(3,'JP',10.00)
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
    store.insertWarehouse(
        Json.obj(
            "warehouseId", "wh-load",
            "name", "Load",
            "engine", "POSTGRESQL",
            "host", db.getHost(),
            "port", db.getMappedPort(5432),
            "database", db.getDatabaseName(),
            "defaultSchema", "sales",
            "username", "wh_reader",
            "status", "ACTIVE"),
        "env:TEST_WH_READER_PASSWORD");
    store.insertDataset(
        Json.obj(
            "datasetId",
            "ds-load",
            "warehouseId",
            "wh-load",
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
    AI.answer("SELECT country, SUM(amount) AS total_amount FROM sales.orders GROUP BY country");
  }

  @AfterEach
  void release() {
    var gate = AI.answerGate.getAndSet(null);
    if (gate != null) gate.countDown();
    callers.shutdownNow();
  }

  private HttpResponse<String> ask() {
    var body =
        Json.write(
            Json.obj(
                "warehouseId",
                "wh-load",
                "datasetId",
                "ds-load",
                "question",
                "Doanh thu theo quốc gia?",
                "mode",
                "DETERMINISTIC"));
    var request =
        HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/query"))
            .timeout(Duration.ofSeconds(60))
            .header("Authorization", TestJwt.bearer(TestJwt.admin()))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build();
    try {
      return http.send(request, HttpResponse.BodyHandlers.ofString());
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  /** Starts every caller behind one start line so the requests really arrive together. */
  private List<CompletableFuture<HttpResponse<String>>> fire(int count) {
    var startLine = new CountDownLatch(1);
    var futures = new ArrayList<CompletableFuture<HttpResponse<String>>>();
    for (int i = 0; i < count; i++)
      futures.add(
          CompletableFuture.supplyAsync(
              () -> {
                try {
                  startLine.await();
                } catch (InterruptedException e) {
                  Thread.currentThread().interrupt();
                }
                return ask();
              },
              callers));
    startLine.countDown();
    return futures;
  }

  private int readerConnections() {
    return jdbc.queryForObject(
        "SELECT count(*) FROM pg_stat_activity WHERE usename = 'wh_reader'", Integer.class);
  }

  private void awaitNoReaderConnections() throws InterruptedException {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    while (readerConnections() > 0 && System.nanoTime() < deadline) Thread.sleep(100);
  }

  @Test
  void twentySimultaneousQuestionsAdmitEightAndRefuseTheRestImmediately() throws Exception {
    for (int round = 1; round <= 2; round++) {
      var gate = new CountDownLatch(1);
      AI.answerStarted = new CountDownLatch(LIMIT);
      AI.answerGate.set(gate);

      var futures = fire(CALLERS);
      // The 8 admitted callers are now waiting on the AI; everyone else must already be answered.
      assertThat(AI.answerStarted.await(20, TimeUnit.SECONDS)).as("round %d", round).isTrue();
      var refused = new ArrayList<HttpResponse<String>>();
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
      while (refused.size() < CALLERS - LIMIT && System.nanoTime() < deadline) {
        refused.clear();
        for (var future : futures) if (future.isDone()) refused.add(future.join());
        Thread.sleep(50);
      }
      assertThat(refused).as("round %d refused while AI is busy", round).hasSize(CALLERS - LIMIT);
      for (var response : refused) {
        assertThat(response.statusCode()).isEqualTo(429);
        var error = Json.map(Json.read(response.body()).get("error"));
        assertThat(error).containsEntry("code", "QUERY_BUSY").containsEntry("retryable", true);
      }
      assertThat(admission.available()).isZero();
      // Refused requests leave no history and never open a warehouse connection.
      assertThat(jdbc.queryForObject("SELECT count(*) FROM query_history", Integer.class))
          .isLessThanOrEqualTo(LIMIT * round);
      assertThat(readerConnections()).isZero();

      AI.answerGate.set(null);
      gate.countDown();
      int succeeded = 0;
      for (var future : futures) {
        var response = future.get(60, TimeUnit.SECONDS);
        if (response.statusCode() == 201) {
          assertThat(Json.read(response.body()).get("status")).isEqualTo("SUCCESS");
          succeeded++;
        }
      }
      assertThat(succeeded).as("round %d", round).isEqualTo(LIMIT);
      assertThat(admission.available()).isEqualTo(LIMIT);
      awaitNoReaderConnections();
      assertThat(readerConnections()).as("warehouse connections closed").isZero();
    }
    assertThat(jdbc.queryForObject("SELECT count(*) FROM query_history", Integer.class))
        .isEqualTo(2 * LIMIT);
  }
}
