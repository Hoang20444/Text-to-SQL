package dev.nla.support;

import com.sun.net.httpserver.HttpServer;
import dev.nla.common.Json;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Test-only stand-in for the Python file parser (T-5.3.1): answers {@code POST /internal/v1/parse}
 * with the same NDJSON shape, a metadata line followed by {@code {"row":[...]}} lines. The real
 * parser is exercised by the AI service's own tests.
 */
public final class FakeFileService {
  public static final String TOKEN = "fedcba9876543210fedcba9876543210";
  public final AtomicReference<Integer> status = new AtomicReference<>(200);
  public final AtomicReference<Map<String, Object>> metadata = new AtomicReference<>();
  public final AtomicReference<List<List<Object>>> rows = new AtomicReference<>(List.of());
  public final AtomicReference<String> lastAuth = new AtomicReference<>();
  private final HttpServer server;

  public FakeFileService() {
    try {
      server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
    server.createContext(
        "/internal/v1/parse",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          lastAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
          StringBuilder out = new StringBuilder();
          if (status.get() == 200) {
            out.append(Json.write(metadata.get())).append('\n');
            for (var row : rows.get()) out.append(Json.write(Json.obj("row", row))).append('\n');
          } else {
            out.append(
                Json.write(
                    Json.obj("detail", Json.obj("code", "FILE_PARSE_ERROR", "message", "broken"))));
          }
          byte[] bytes = out.toString().getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/x-ndjson");
          exchange.sendResponseHeaders(status.get(), bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    server.start();
  }

  public String url() {
    return "http://127.0.0.1:" + server.getAddress().getPort();
  }

  public void stop() {
    server.stop(0);
  }

  /** Orders file: id, customer (Vietnamese), amount, paid flag and order date. */
  public void answerOrders() {
    status.set(200);
    metadata.set(
        Json.obj(
            "fileType",
            "CSV",
            "rowCount",
            3,
            "columns",
            List.of(
                column("Order ID", "order_id", "BIGINT", false),
                column("Khách hàng", "khach_hang", "STRING", false),
                column("Amount", "amount", "DECIMAL", true),
                column("Paid", "paid", "BOOLEAN", false),
                column("Ngày đặt", "ngay_dat", "DATE", false)),
            "sheets",
            List.of(),
            "warnings",
            List.of("Encoding: utf-8; delimiter: ','")));
    rows.set(
        List.of(
            List.of("1", "Nguyễn An", "10.50", "true", "2024-01-15"),
            java.util.Arrays.asList("2", "O'Brien", null, "false", "2024-02-20"),
            List.of("3", "=HYPERLINK(\"x\")", "7.25", "true", "2024-03-05")));
  }

  public static Map<String, Object> column(
      String sourceName, String name, String dataType, boolean nullable) {
    return Json.obj(
        "sourceName", sourceName, "name", name, "dataType", dataType, "nullable", nullable);
  }
}
