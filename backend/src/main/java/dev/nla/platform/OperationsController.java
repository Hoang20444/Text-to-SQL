package dev.nla.platform;

import dev.nla.ai.AiClient;
import dev.nla.common.Errors;
import dev.nla.common.Json;
import dev.nla.common.Page;
import dev.nla.store.Store;
import dev.nla.warehouse.Adapters;
import jakarta.annotation.PreDestroy;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.springframework.core.env.Environment;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only diagnostics. Neither raw probes nor audit payloads cross the public API. */
@RestController
@PreAuthorize("hasRole('ADMIN')")
@RequestMapping("/api/v1")
public class OperationsController {
  private final Store store;
  private final Adapters adapters;
  private final AiClient ai;
  private final Environment environment;
  private final HttpClient http =
      HttpClient.newBuilder()
          .connectTimeout(Duration.ofSeconds(2))
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();
  private final ThreadPoolExecutor probes =
      new ThreadPoolExecutor(8, 8, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(40));

  public OperationsController(
      Store store, Adapters adapters, AiClient ai, Environment environment) {
    this.store = store;
    this.adapters = adapters;
    this.ai = ai;
    this.environment = environment;
  }

  @PreDestroy
  void stop() {
    probes.shutdownNow();
  }

  @GetMapping("/audit/events")
  Object audit(@RequestParam Map<String, String> parameters) {
    return Page.of(
        store.auditEvents(5000), parameters, "createdAt", Set.of("createdAt", "action", "actor"));
  }

  @GetMapping("/monitoring/operations")
  Object monitoring() {
    var services =
        List.of(
            probe("java", () -> payload("java", "UP")),
            probe("ai", this::aiDiagnostics),
            probe("parser", this::parserDiagnostics));
    var warehouses = new ArrayList<CompletableFuture<Map<String, Object>>>();
    for (var warehouse : store.warehouses().stream().limit(30).toList()) {
      String id = Json.str(warehouse, "warehouseId");
      warehouses.add(probe(id, () -> warehouseDiagnostics(id, warehouse)));
    }
    return Json.obj(
        "checkedAt", Instant.now().toString(),
        "services", services.stream().map(CompletableFuture::join).toList(),
        "warehouses", warehouses.stream().map(CompletableFuture::join).toList(),
        "events", store.auditEvents(12));
  }

  private CompletableFuture<Map<String, Object>> probe(
      String id, Supplier<Map<String, Object>> operation) {
    try {
      return CompletableFuture.supplyAsync(operation, probes)
          .completeOnTimeout(payload(id, "TIMEOUT"), 4, TimeUnit.SECONDS)
          .exceptionally(error -> payload(id, "UNAVAILABLE"));
    } catch (RejectedExecutionException busy) {
      return CompletableFuture.completedFuture(payload(id, "BUSY"));
    }
  }

  private Map<String, Object> warehouseDiagnostics(String id, Map<String, Object> warehouse) {
    var result = payload(id, "NOT_PROBED");
    result.put("name", warehouse.get("name"));
    result.put("engine", warehouse.get("engine"));
    if (!"ACTIVE".equals(warehouse.get("status"))) return result;
    try {
      String password = adapters.password(store.credential(id));
      result.put(
          "status",
          adapters.get(warehouse).testConnection(warehouse, password) ? "UP" : "UNAVAILABLE");
    } catch (Exception unavailable) {
      result.put("status", "UNAVAILABLE");
    }
    return result;
  }

  private Map<String, Object> aiDiagnostics() {
    if (environment.getProperty("PYTHON_AI_URL", "").isBlank())
      return payload("ai", "NOT_CONFIGURED");
    var raw = ai.invoke("diagnostics", Json.obj("correlationId", Errors.correlation()), 3);
    String status = "UP".equals(raw.get("status")) ? "UP" : "DEGRADED";
    var result = payload("ai", status);
    var queue = Json.map(raw.get("queue"));
    Map.of("active", "activeRequests", "waiting", "waitingRequests", "limit", "maxConcurrent")
        .forEach(
            (name, key) -> {
              if (queue.get(key) instanceof Number value && value.longValue() >= 0)
                result.put(name, value);
            });
    return result;
  }

  private Map<String, Object> parserDiagnostics() {
    String base = environment.getProperty("FILE_SERVICE_URL", "");
    String token = environment.getProperty("FILE_SERVICE_TOKEN", "");
    if (base.isBlank() || token.length() < 32) return payload("parser", "NOT_CONFIGURED");
    try {
      URI uri = URI.create(base + "/internal/v1/diagnostics");
      if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null)
        return payload("parser", "NOT_CONFIGURED");
      var response =
          http.send(
              HttpRequest.newBuilder(uri)
                  .timeout(Duration.ofSeconds(3))
                  .header("Authorization", "Bearer " + token)
                  .GET()
                  .build(),
              HttpResponse.BodyHandlers.ofInputStream());
      try (InputStream input = response.body()) {
        if (response.statusCode() != 200) return payload("parser", "UNAVAILABLE");
        var bytes = input.readNBytes(8193);
        if (bytes.length > 8192) return payload("parser", "UNAVAILABLE");
        var raw = Json.read(new String(bytes, StandardCharsets.UTF_8));
        var result = payload("parser", "ok".equals(raw.get("status")) ? "UP" : "DEGRADED");
        if (raw.get("activeJobs") instanceof Number active && active.longValue() >= 0)
          result.put("active", active);
        if (raw.get("maxConcurrent") instanceof Number limit && limit.longValue() >= 0)
          result.put("limit", limit);
        return result;
      }
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return payload("parser", "TIMEOUT");
    } catch (Exception unavailable) {
      return payload("parser", "UNAVAILABLE");
    }
  }

  private static Map<String, Object> payload(String id, String status) {
    return Json.obj("id", id, "status", status);
  }
}
