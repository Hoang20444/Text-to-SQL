package dev.nla.imports;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.nla.common.Json;
import dev.nla.support.FakeAi;
import dev.nla.support.TestJwt;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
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
 * T-5.1.1 + T-5.2.1 on the three target engines: a warehouse registered with a separate import
 * writer, a MySQL-style script validated into a reviewed plan, executed only from that stored plan
 * and loaded into the dedicated nla_import namespace by the writer account.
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
      "TEST_IMPORT_PASSWORD=" + SqlImportThreeEngineIntegrationTest.IMPORT_PASSWORD
    })
@AutoConfigureMockMvc
@Testcontainers
@Import(TestJwt.DecoderConfig.class)
class SqlImportThreeEngineIntegrationTest {
  static final String IMPORT_PASSWORD = "Import#Pass123";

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

  /** A business table to protect, plus the import namespace the writer may use. */
  @BeforeAll
  static void provision() throws Exception {
    try (Connection c = admin("POSTGRESQL");
        Statement s = c.createStatement()) {
      s.execute("CREATE SCHEMA sales");
      s.execute("CREATE TABLE sales.orders (order_id int PRIMARY KEY)");
      s.execute("CREATE SCHEMA nla_import");
      s.execute("CREATE ROLE nla_importer LOGIN PASSWORD '" + IMPORT_PASSWORD + "'");
      s.execute("GRANT USAGE, CREATE ON SCHEMA nla_import TO nla_importer");
    }
    try (Connection c = admin("MYSQL");
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE sales");
      s.execute("CREATE TABLE sales.orders (order_id int PRIMARY KEY)");
      s.execute("CREATE DATABASE nla_import");
      s.execute("CREATE USER 'nla_importer'@'%' IDENTIFIED BY '" + IMPORT_PASSWORD + "'");
      s.execute("GRANT ALL PRIVILEGES ON nla_import.* TO 'nla_importer'@'%'");
    }
    try (Connection c = admin("SQL_SERVER");
        Statement s = c.createStatement()) {
      s.execute("CREATE DATABASE salesdb");
      s.execute("USE salesdb");
      s.execute("EXEC('CREATE SCHEMA sales')");
      s.execute("CREATE TABLE sales.orders (order_id int PRIMARY KEY)");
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

  private static Connection admin(String engine) throws SQLException {
    return switch (engine) {
      case "POSTGRESQL" ->
          DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
      case "MYSQL" -> DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
      default ->
          DriverManager.getConnection(mssql.getJdbcUrl(), mssql.getUsername(), mssql.getPassword());
    };
  }

  /** The import writer itself, outside the application. */
  private static Connection importer(String engine) throws SQLException {
    return switch (engine) {
      case "POSTGRESQL" ->
          DriverManager.getConnection(pg.getJdbcUrl(), "nla_importer", IMPORT_PASSWORD);
      case "MYSQL" ->
          DriverManager.getConnection(
              "jdbc:mysql://"
                  + mysql.getHost()
                  + ":"
                  + mysql.getMappedPort(3306)
                  + "/nla_import?allowPublicKeyRetrieval=true&useSSL=false",
              "nla_importer",
              IMPORT_PASSWORD);
      default ->
          DriverManager.getConnection(
              mssql.getJdbcUrl() + ";databaseName=salesdb", "nla_importer", IMPORT_PASSWORD);
    };
  }

  private static String table(String engine, String schema, String name) {
    return switch (engine) {
      case "MYSQL" -> "`" + schema + "`.`" + name + "`";
      case "SQL_SERVER" -> "salesdb.[" + schema + "].[" + name + "]";
      default -> "\"" + schema + "\".\"" + name + "\"";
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

  /** Registers the warehouse with its reader and import writer and makes it ACTIVE. */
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
    body.put("name", "Import " + engine + " " + System.nanoTime());
    body.put("engine", engine);
    body.put("defaultSchema", "sales");
    body.put("importUsername", "nla_importer");
    body.put("importCredentialReference", "env:TEST_IMPORT_PASSWORD");
    var created =
        json(
            as(TestJwt.admin(), post("/api/v1/warehouses"), body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.importUsername").value("nla_importer"))
                .andExpect(jsonPath("$.importCredentialReference").doesNotExist()));
    String id = Json.str(created, "warehouseId");
    as(TestJwt.admin(), post("/api/v1/warehouses/" + id + "/test"), null)
        .andExpect(jsonPath("$.reachable").value(true));
    return id;
  }

  private ResultActions validate(String token, String warehouseId, String name, String sql)
      throws Exception {
    var file =
        new MockMultipartFile(
            "file", name, "application/sql", sql.getBytes(StandardCharsets.UTF_8));
    return mvc.perform(
        multipart("/api/v1/import/sql/validate")
            .file(file)
            .param("warehouseId", warehouseId)
            .param("sourceDialect", "AUTO_DETECT")
            .param("targetSchema", "nla_import")
            .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(token)));
  }

  private Map<String, Object> awaitRun(String runId) throws Exception {
    for (int i = 0; i < 300; i++) {
      var run = json(as(TestJwt.admin(), get("/api/v1/import/sql/runs/" + runId), null));
      if (!"RUNNING".equals(run.get("status"))) return run;
      Thread.sleep(100);
    }
    throw new AssertionError("import did not finish");
  }

  private static final String MYSQL_SCRIPT =
      """
      CREATE TABLE `customers_%1$s` (
        `id` INT NOT NULL PRIMARY KEY,
        `name` VARCHAR(100) NOT NULL,
        `city` VARCHAR(60),
        `joined` DATE
      );
      INSERT INTO `customers_%1$s` (`id`, `name`, `city`, `joined`) VALUES
        (1, 'Nguyễn An', 'Hà Nội', '2024-01-15'),
        (2, 'Trần Bình', NULL, '2024-02-20'),
        (3, 'O''Brien', 'Đà Nẵng', '2024-03-05');
      """;

  /** US-5.1 AC1–AC3: detect, preview, then load only from the stored plan with the writer. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void mySqlScriptIsPreviewedThenLoadedIntoTheImportNamespace(String engine) throws Exception {
    String warehouseId = registerWarehouse(engine);
    String suffix = engine.toLowerCase();
    var plan =
        json(
            validate(TestJwt.admin(), warehouseId, "customers.sql", MYSQL_SCRIPT.formatted(suffix))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detectedDialect").value("MYSQL"))
                .andExpect(jsonPath("$.targetEngine").value(engine))
                .andExpect(
                    jsonPath("$.mode").value(engine.equals("MYSQL") ? "NATIVE" : "CROSS_DIALECT"))
                .andExpect(jsonPath("$.statementCount").value(2))
                .andExpect(jsonPath("$.preview.schemas[0].name").value("nla_import"))
                .andExpect(
                    jsonPath("$.preview.schemas[0].tables[0].name").value("customers_" + suffix))
                .andExpect(jsonPath("$.preview.schemas[0].tables[0].columns.length()").value(4))
                .andExpect(jsonPath("$.preview.statements[1].kind").value("INSERT"))
                .andExpect(jsonPath("$.canonicalSteps").doesNotExist()));
    // The preview never repeats literal values from the file.
    assertThat(Json.write(plan)).doesNotContain("Nguyễn An", "O'Brien");
    // Nothing is written before the admin confirms.
    try (Connection c = admin(engine);
        Statement s = c.createStatement()) {
      assertThatThrownBy(
              () ->
                  s.executeQuery(
                      "SELECT 1 FROM " + table(engine, "nla_import", "customers_" + suffix)))
          .isInstanceOf(SQLException.class);
    }

    var confirm =
        Json.obj(
            "planId", plan.get("planId"),
            "planDigest", plan.get("planDigest"),
            "idempotencyKey", "import-" + suffix);
    var started =
        json(
            as(TestJwt.admin(), post("/api/v1/import/sql/runs"), confirm)
                .andExpect(status().isAccepted()));
    var run = awaitRun(Json.str(started, "runId"));
    assertThat(run.get("status")).as(engine).isEqualTo("SUCCESS");
    assertThat(((Number) run.get("rowsAffected")).intValue()).as(engine).isEqualTo(3);
    // Same key and plan returns the same run instead of importing twice.
    as(TestJwt.admin(), post("/api/v1/import/sql/runs"), confirm)
        .andExpect(jsonPath("$.runId").value(started.get("runId")));

    try (Connection c = admin(engine);
        Statement s = c.createStatement();
        ResultSet rs =
            s.executeQuery(
                "SELECT name, city FROM "
                    + table(engine, "nla_import", "customers_" + suffix)
                    + " ORDER BY id")) {
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).as(engine).isEqualTo("Nguyễn An");
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(2)).as(engine).isNull();
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).as(engine).isEqualTo("O'Brien");
      assertThat(rs.next()).isFalse();
    }

    // A second plan for the same table is refused: imports never overwrite.
    validate(TestJwt.admin(), warehouseId, "again.sql", MYSQL_SCRIPT.formatted(suffix))
        .andExpect(status().isConflict());
    as(TestJwt.viewer(), get("/api/v1/import/sql/runs"), null).andExpect(status().isOk());
  }

  /** AC1: destructive or administrative statements are rejected before any plan exists. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void destructiveScriptsAndOtherRolesAreRejected(String engine) throws Exception {
    String warehouseId = registerWarehouse(engine);
    for (String sql :
        List.of(
            "DROP TABLE orders;",
            "CREATE TABLE t (id INT); ALTER TABLE t ADD c INT;",
            "GRANT SELECT ON t TO someone;",
            "CREATE TABLE t (id INT); DELETE FROM t;",
            "EXEC xp_cmdshell 'dir';")) {
      // Named at once, even with AUTO_DETECT and a dialect-neutral script.
      validate(TestJwt.admin(), warehouseId, "bad.sql", sql)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.error.code").value("UNSUPPORTED_IMPORT_FEATURE"));
    }
    validate(TestJwt.admin(), warehouseId, "drop.sql", "DROP TABLE orders;")
        .andExpect(jsonPath("$.error.message").value(org.hamcrest.Matchers.containsString("DROP")));
    // Words inside string values are data, not statements.
    var note =
        new MockMultipartFile(
            "file",
            "note.sql",
            "application/sql",
            ("CREATE TABLE note_"
                    + engine.toLowerCase()
                    + " (id INT PRIMARY KEY, txt VARCHAR(50));"
                    + " INSERT INTO note_"
                    + engine.toLowerCase()
                    + " (id, txt) VALUES (1, 'please; DROP me');")
                .getBytes(StandardCharsets.UTF_8));
    mvc.perform(
            multipart("/api/v1/import/sql/validate")
                .file(note)
                .param("warehouseId", warehouseId)
                .param("sourceDialect", engine)
                .param("targetSchema", "nla_import")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isOk());
    // A business schema the writer can see but not create in is refused before any plan.
    var plain =
        new MockMultipartFile(
            "file",
            "x.sql",
            "application/sql",
            "CREATE TABLE x (id INT);".getBytes(StandardCharsets.UTF_8));
    mvc.perform(
            multipart("/api/v1/import/sql/validate")
                .file(plain)
                .param("warehouseId", warehouseId)
                .param("sourceDialect", engine)
                .param("targetSchema", "sales")
                .header(HttpHeaders.AUTHORIZATION, TestJwt.bearer(TestJwt.admin())))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.error.message")
                .value(org.hamcrest.Matchers.containsString("quyền tạo bảng")));
    validate(TestJwt.admin(), warehouseId, "notes.txt", "CREATE TABLE t (id INT);")
        .andExpect(status().isBadRequest());
    validate(TestJwt.analyst(), warehouseId, "ok.sql", "CREATE TABLE t (id INT);")
        .andExpect(status().isForbidden());
    try (Connection c = admin(engine);
        Statement s = c.createStatement();
        ResultSet rs = s.executeQuery("SELECT count(*) FROM " + table(engine, "sales", "orders"))) {
      assertThat(rs.next()).isTrue();
    }
  }

  /** AC3: the import writer can create tables only in its own namespace. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL", "MYSQL", "SQL_SERVER"})
  void importWriterCannotTouchBusinessTables(String engine) throws Exception {
    try (Connection c = importer(engine);
        Statement s = c.createStatement()) {
      assertThatThrownBy(
              () -> s.execute("CREATE TABLE " + table(engine, "sales", "intruder") + " (id INT)"))
          .isInstanceOf(SQLException.class);
      assertThatThrownBy(
              () -> s.execute("INSERT INTO " + table(engine, "sales", "orders") + " VALUES (1)"))
          .isInstanceOf(SQLException.class);
    }
  }

  /** US-5.2 AC2: a warehouse without an import writer says so instead of using the reader. */
  @ParameterizedTest
  @ValueSource(strings = {"POSTGRESQL"})
  void missingImportWriterIsReportedClearly(String engine) throws Exception {
    String warehouseId = registerWarehouse(engine);
    as(
            TestJwt.admin(),
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                "/api/v1/warehouses/" + warehouseId),
            Json.obj("importUsername", "", "importCredentialReference", ""))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.importUsername").isEmpty());
    validate(TestJwt.admin(), warehouseId, "ok.sql", "CREATE TABLE t_missing (id INT);")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.error.message").value(org.hamcrest.Matchers.containsString("SQL Import")));
    // Half a writer is rejected.
    as(
            TestJwt.admin(),
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                "/api/v1/warehouses/" + warehouseId),
            Json.obj("importUsername", "nla_importer"))
        .andExpect(status().isBadRequest());
  }
}
