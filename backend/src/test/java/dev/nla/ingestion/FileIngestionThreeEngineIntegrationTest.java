package dev.nla.ingestion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.support.FakeAi;
import dev.nla.support.FakeFileService;
import dev.nla.support.TestJwt;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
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
 * T-5.3.2 on the three target engines: an uploaded file parsed by the file service, previewed with
 * normalized columns and 20 sample rows, checked against the chosen column types, loaded in batches
 * by the import writer and registered as a dataset with provenance (US-5.3, US-5.2 AC4).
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
      "FILE_SERVICE_TOKEN=" + FakeFileService.TOKEN,
      "TEST_IMPORT_PASSWORD=" + FileIngestionThreeEngineIntegrationTest.IMPORT_PASSWORD
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class FileIngestionThreeEngineIntegrationTest {
  static final String IMPORT_PASSWORD = "Import#Pass123";

  @Container @ServiceConnection
  static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:16-alpine");

  @Container static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4");

  @Container
  static MSSQLServerContainer<?> mssql =
      new MSSQLServerContainer<>("mcr.microsoft.com/mssql/server:2022-CU22-ubuntu-22.04")
          .acceptLicense();

  static final FakeFileService FILES = new FakeFileService();
  static Path uploads;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) throws Exception {
    uploads = Files.createTempDirectory("nla-uploads");
    registry.add("FILE_SERVICE_URL", FILES::url);
    registry.add("FILE_UPLOAD_DIRECTORY", () -> uploads.toString());
    registry.add("WAREHOUSE_ALLOWED_HOSTS", () -> String.join(",", pg.getHost(), "localhost"));
    registry.add("TEST_PG_PASSWORD", pg::getPassword);
    registry.add("TEST_MYSQL_PASSWORD", mysql::getPassword);
    registry.add("TEST_MSSQL_PASSWORD", mssql::getPassword);
  }

  @AfterAll
  static void stopFiles() {
    FILES.stop();
  }

  @Autowired MockMvc mvc;

  @BeforeAll
  static void provision() throws Exception {
    try (Connection c = admin("POSTGRESQL");
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA sales");
      s.execute("CREATE SCHEMA nla_import");
      s.execute("CREATE ROLE nla_importer LOGIN PASSWORD '" + IMPORT_PASSWORD + "'");
      s.execute("GRANT USAGE, CREATE ON SCHEMA nla_import TO nla_importer");
    }
    try (Connection c = admin("MYSQL");
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE sales");
      s.execute("CREATE DATABASE nla_import");
      s.execute("CREATE USER 'nla_importer'@'%' IDENTIFIED BY '" + IMPORT_PASSWORD + "'");
      s.execute("GRANT ALL PRIVILEGES ON nla_import.* TO 'nla_importer'@'%'");
    }
    try (Connection c = admin("SQL_SERVER");
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE salesdb");
      s.execute("USE salesdb");
      s.execute("EXEC('CREATE SCHEMA sales')");
      s.execute("EXEC('CREATE SCHEMA nla_import')");
      s.execute(
          "CREATE LOGIN nla_importer WITH PASSWORD = '"
              + IMPORT_PASSWORD
              + "', CHECK_POLICY = OFF");
      s.execute("CREATE USER nla_importer FOR LOGIN nla_importer");
      s.execute("GRANT CREATE TABLE TO nla_importer");
      s.execute("GRANT ALTER, SELECT, INSERT, REFERENCES ON SCHEMA::nla_import TO nla_importer");
    }
  }

  @BeforeEach
  void orders() {
    FILES.answerOrders();
  }

  private static Connection admin(String engine) throws SQLException {
    return switch (engine) {
      case "POSTGRESQL" ->
          DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
      case "MYSQL" -> DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
      default ->
          DriverManager.getConnection(mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
    };
  }

  private static String table(String engine, String name) {
    return switch (engine) {
      case "MYSQL" -> "`nla_import`.`" + name + "`";
      case "SQL_SERVER" -> "salesdb.[nla_import].[" + name + "]";
      default -> "\"nla_import\".\"" + name + "\"";
    };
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

  private String registerWarehouse(String engine) throws Exception {
    var body =
        switch (engine) {
          case "POSTGRESQL" ->
              Json.obj(
                  "host", pg.getHost(),
                  "port", pg.getMappedPort(5432),
                  "database", pg.getDatabaseName(),
                  "username", pg.getUsername(),
                  "credentialReference", "env:TEST_PG_PASSWORD");
          case "MYSQL" ->
              Json.obj(
                  "host", mysql.getHost(),
                  "port", mysql.getMappedPort(3306),
                  "database", "sales",
                  "username", "root",
                  "credentialReference", "env:TEST_MYSQL_PASSWORD");
          default ->
              Json.obj(
                  "host", mssql.getHost(),
                  "port", mssql.getMappedPort(1433),
                  "database", "salesdb",
                  "username", mssql.getUsername(),
                  "credentialReference", "env:TEST_MSSQL_PASSWORD");
        };
    body.put("name", "Files " + engine + " " + System.nanoTime());
    body.put("engine", engine);
    body.put("defaultSchema", "sales");
    body.put("importUsername", "nla_importer");
    body.put("importCredentialReference", "env:TEST_IMPORT_PASSWORD");
    var created =
        json(as(TestJwt.admin(), post("/api/v1/warehouses"), body).andExpect(status().isCreated()));
    String id = Json.str(created, "warehouseId");
    as(TestJwt.admin(), post("/api/v1/warehouses/" + id + "/test"), null)
        .andExpect(jsonPath("$.reachable").value(true));
    // ANALYST uploads files (US-5.3) into warehouses granted to it.
    as(TestJwt.admin(), get("/api/v1/warehouses/" + id), null).andExpect(status().isOk());
    return id;
  }

  private ResultActions upload(String token) throws Exception {
    var file =
        new MockMultipartFile(
            "file",
            "don-hang.csv",
            "text/csv",
            "Order ID,Khách hàng,Amount,Paid,Ngày đặt\n".getBytes(StandardCharsets.UTF_8));
    return mvc.perform(
        multipart("/api/v1/warehouse/ingestion/files")
            .file(file)
            .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token)));
  }

  private Map<String, Object> awaitRun(String runId) throws Exception {
    for (int i = 0; i < 300; i++) {
      var run =
          json(as(TestJwt.admin(), get("/api/v1/warehouse/ingestion/files/runs/" + runId), null));
      if (!List.of("PENDING", "RUNNING").contains(run.get("status"))) return run;
      Thread.sleep(100);
    }
    throw new AssertionError("file ingestion did not finish");
  }

  /** US-5.3 AC1–AC3 and US-5.2 AC4 on each engine. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void fileIsPreviewedLoadedInBatchesAndRegisteredAsDataset(String engine) throws Exception {
    String warehouseId = registerWarehouse(engine);
    String suffix = engine.toLowerCase();

    var uploaded =
        json(
            upload(TestJwt.admin())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fileType").value("CSV"))
                .andExpect(jsonPath("$.rowCount").value(3))
                .andExpect(jsonPath("$.columns[1].sourceName").value("Khách hàng"))
                .andExpect(jsonPath("$.columns[1].name").value("khach_hang"))
                .andExpect(jsonPath("$.previewRows.length()").value(3))
                .andExpect(jsonPath("$.previewRows[0][1]").value("Nguyễn An")));
    assertThat(FILES.lastAuth.get()).isEqualTo("Bearer " + FakeFileService.TOKEN);
    String uploadId = Json.str(uploaded, "id");

    as(
            TestJwt.admin(),
            get("/api/v1/warehouse/ingestion/files/targets?warehouseId=" + warehouseId),
            null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.namespaces", org.hamcrest.Matchers.hasItem("nla_import")))
        .andExpect(
            jsonPath(
                "$.namespaces", org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasItem("sales"))));

    var mapping = new ArrayList<>(Json.objects(uploaded.get("columns")));
    var plan =
        json(
            as(
                    TestJwt.admin(),
                    post("/api/v1/warehouse/ingestion/files/" + uploadId + "/validate"),
                    Json.obj(
                        "warehouseId",
                        warehouseId,
                        "targetSchema",
                        "nla_import",
                        "targetTable",
                        "orders_" + suffix,
                        "datasetName",
                        "Đơn hàng " + engine,
                        "columns",
                        mapping))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("VALIDATED"))
                .andExpect(jsonPath("$.layers.length()").value(4))
                .andExpect(jsonPath("$.layers[3].table").value("orders_" + suffix + "_mart"))
                .andExpect(jsonPath("$.fileDigest").doesNotExist()));

    var started =
        json(
            as(
                    TestJwt.admin(),
                    post("/api/v1/warehouse/ingestion/files/runs"),
                    Json.obj(
                        "planId", plan.get("id"),
                        "digest", plan.get("digest"),
                        "idempotencyKey", "file-" + suffix))
                .andExpect(status().isAccepted()));
    var run = awaitRun(Json.str(started, "id"));
    assertThat(run.get("status")).as(engine + " " + run.get("error")).isEqualTo("SUCCESS");
    String datasetId = Json.str(run, "datasetId");
    assertThat(datasetId).as(engine).startsWith("ds-");

    try (Connection c = admin(engine);
        Statement s = c.createStatement();
        ResultSet rs =
            s.executeQuery(
                "SELECT khach_hang, amount FROM "
                    + table(engine, "orders_" + suffix + "_mart")
                    + " ORDER BY order_id")) {
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).as(engine).isEqualTo("Nguyễn An");
      assertThat(rs.getBigDecimal(2)).as(engine).isEqualByComparingTo("10.50");
      assertThat(rs.next()).isTrue();
      assertThat(rs.getBigDecimal(2)).as(engine).isNull();
      assertThat(rs.next()).isTrue();
      // Formula-looking text is stored as data, never evaluated.
      assertThat(rs.getString(1)).as(engine).isEqualTo("=HYPERLINK(\"x\")");
      assertThat(rs.next()).isFalse();
    }

    // The new dataset is queryable right away and records where the table came from.
    as(TestJwt.admin(), get("/api/v1/datasets/" + datasetId), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(jsonPath("$.provenance.kind").value("FILE_UPLOAD"))
        .andExpect(jsonPath("$.provenance.runId").value(run.get("id")))
        .andExpect(jsonPath("$.allowedTables[0].name").value("orders_" + suffix + "_mart"));

    // The same target table cannot be loaded twice.
    var again = json(upload(TestJwt.admin()));
    as(
            TestJwt.admin(),
            post("/api/v1/warehouse/ingestion/files/" + again.get("id") + "/validate"),
            Json.obj(
                "warehouseId",
                warehouseId,
                "targetSchema",
                "nla_import",
                "targetTable",
                "orders_" + suffix,
                "datasetName",
                "Lặp lại",
                "columns",
                mapping))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.code").value("FILE_TARGET_CONFLICT"));
  }

  /** US-5.3 AC4: broken files and wrong column types are explained, nothing is loaded. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL"})
  void brokenFilesAndWrongTypesAreExplained(String engine) throws Exception {
    String warehouseId = registerWarehouse(engine);
    FILES.status.set(422);
    upload(TestJwt.admin())
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.error.code").value("FILE_PARSE_ERROR"))
        .andExpect(jsonPath("$.error.message").value(org.hamcrest.Matchers.containsString("File")));

    FILES.answerOrders();
    var uploaded = json(upload(TestJwt.admin()));
    var mapping = new ArrayList<Map<String, Object>>();
    for (var column : Json.objects(uploaded.get("columns")))
      mapping.add(new java.util.LinkedHashMap<>(column));
    mapping.get(1).put("dataType", "BIGINT");
    as(
            TestJwt.admin(),
            post("/api/v1/warehouse/ingestion/files/" + uploaded.get("id") + "/validate"),
            Json.obj(
                "warehouseId", warehouseId,
                "targetSchema", "nla_import",
                "targetTable", "orders_wrong",
                "datasetName", "Sai kiểu",
                "columns", mapping))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.error.code").value("FILE_MAPPING_INVALID"))
        .andExpect(
            jsonPath("$.error.message")
                .value(org.hamcrest.Matchers.containsString("dòng 1, cột 2")));

    // Writers only: a namespace without CREATE for the import writer is refused.
    mapping.get(1).put("dataType", "STRING");
    as(
            TestJwt.admin(),
            post("/api/v1/warehouse/ingestion/files/" + uploaded.get("id") + "/validate"),
            Json.obj(
                "warehouseId", warehouseId,
                "targetSchema", "sales",
                "targetTable", "orders_outside",
                "datasetName", "Ngoài vùng",
                "columns", mapping))
        .andExpect(status().isBadRequest());

    upload(TestJwt.viewer()).andExpect(status().isForbidden());
  }
}
