package dev.nla.ai;

import dev.nla.common.ApiException;
import dev.nla.common.Json;
import dev.nla.query.QueryDeadline;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Calls the private Python AI service; it only returns a candidate SQL, Java decides the rest. */
@Component
public class AiClient {
  private final Environment env;
  private final HttpClient http =
      HttpClient.newBuilder()
          .connectTimeout(Duration.ofSeconds(5))
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();

  public AiClient(Environment env) {
    this.env = env;
  }

  /**
   * Private non-query capabilities of the AI service: the provider status and the transformation
   * compiler (T-6.1.1 ↔ T-6.1.2), which turns a stage definition into a guarded SELECT.
   */
  public Map<String, Object> invoke(String path, Map<String, Object> request, int timeoutSeconds) {
    if (!Set.of("model-provider/status", "transform-plan", "diagnostics").contains(path))
      throw ApiException.bad("Private capability không hợp lệ.");
    String base = env.getProperty("PYTHON_AI_URL", "");
    String token = env.getProperty("PYTHON_AI_TOKEN", "");
    if (base.isBlank() || token.length() < 32)
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "LLM_ERROR", "Chưa cấu hình dịch vụ xử lý.");
    try {
      URI uri = URI.create(base + "/internal/v1/" + path);
      if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null)
        throw new IllegalArgumentException();
      var response =
          http.send(
              HttpRequest.newBuilder(uri)
                  .timeout(Duration.ofSeconds(QueryDeadline.seconds(timeoutSeconds)))
                  .header("Content-Type", "application/json")
                  .header("Authorization", "Bearer " + token)
                  .header("X-Correlation-ID", Json.str(request, "correlationId"))
                  .POST(HttpRequest.BodyPublishers.ofString(Json.write(request)))
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      if (response.body().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 1048576)
        throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_ERROR", "Phản hồi vượt giới hạn.");
      var body = Json.read(response.body());
      if (response.statusCode() != 200) {
        var error = Json.map(body.get("error"));
        String code = Json.str(error.isEmpty() ? body : error, "code");
        if (code.equals("SEMANTIC_MODEL_INVALID"))
          throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              code,
              "Biểu thức biến đổi không hợp lệ: chỉ dùng cột đầu vào, hàm được phép và GROUP BY"
                  + " khớp các cột tổng hợp.");
        if (code.equals("INVALID_REQUEST")) throw ApiException.bad("Cấu hình xử lý không hợp lệ.");
        throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "LLM_ERROR",
            path.equals("transform-plan")
                ? "Dịch vụ biên dịch biến đổi chưa sẵn sàng."
                : "Không đọc được cấu hình model từ dịch vụ xử lý.");
      }
      return body;
    } catch (ApiException exception) {
      throw exception;
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(
          HttpStatus.GATEWAY_TIMEOUT, "QUERY_TIMEOUT", "Yêu cầu truy vấn đã dừng.");
    } catch (Exception exception) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "LLM_ERROR", "Không kết nối được dịch vụ xử lý.");
    }
  }

  static final Set<String> KNOWLEDGE_ACTIONS =
      Set.of("status", "index", "search", "examples", "remember", "forget");

  /**
   * Calls the dataset knowledge store of the AI service (T-4.1.2). Every failure (not configured,
   * unreachable, timeout, index not ready, malformed answer) becomes {@code 503
   * KNOWLEDGE_UNAVAILABLE}: knowledge is optional and must never expose internals.
   */
  public Map<String, Object> knowledge(
      String action, Map<String, Object> request, int timeoutSeconds) {
    if (!KNOWLEDGE_ACTIONS.contains(action))
      throw new IllegalArgumentException("Unknown knowledge action");
    String base = env.getProperty("PYTHON_AI_URL", "");
    String token = env.getProperty("PYTHON_AI_TOKEN", "");
    if (base.isBlank() || token.length() < 32)
      throw knowledgeUnavailable("Dịch vụ AI chưa được cấu hình nên chưa dùng được kho tri thức.");
    try {
      URI uri = URI.create(base + "/internal/v1/knowledge/" + action);
      if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null)
        throw new IllegalArgumentException();
      var response =
          http.send(
              HttpRequest.newBuilder(uri)
                  .timeout(Duration.ofSeconds(timeoutSeconds))
                  .header("Content-Type", "application/json")
                  .header("Authorization", "Bearer " + token)
                  .header("X-Correlation-ID", Json.str(request, "correlationId"))
                  .POST(HttpRequest.BodyPublishers.ofString(Json.write(request)))
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() != 200)
        throw knowledgeUnavailable(
            "Kho tri thức chưa sẵn sàng hoặc tạm lỗi; hãy đồng bộ lại chỉ mục.");
      if (response.body().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 4194304)
        throw knowledgeUnavailable("Phản hồi kho tri thức vượt giới hạn.");
      return Json.read(response.body());
    } catch (ApiException exception) {
      throw exception;
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw knowledgeUnavailable("Yêu cầu tới kho tri thức đã dừng.");
    } catch (Exception exception) {
      throw knowledgeUnavailable("Không kết nối được kho tri thức của dịch vụ AI.");
    }
  }

  private static ApiException knowledgeUnavailable(String message) {
    return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "KNOWLEDGE_UNAVAILABLE", message);
  }

  /**
   * Asks the AI service for a semantic draft (T-3.2.2). The draft is untrusted: the caller checks
   * every definition again. Provider problems map to controlled errors; the manual semantic editor
   * keeps working whatever happens here.
   */
  public Map<String, Object> semanticAssist(Map<String, Object> request) {
    String base = env.getProperty("PYTHON_AI_URL", "");
    String token = env.getProperty("PYTHON_AI_TOKEN", "");
    if (base.isBlank() || token.length() < 32)
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "PROVIDER_UNAVAILABLE",
          "Dịch vụ AI chưa được cấu hình; vẫn có thể tạo định nghĩa thủ công.");
    HttpResponse<String> response;
    try {
      URI uri = URI.create(base + "/internal/v1/semantic-assist");
      if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null)
        throw new IllegalArgumentException();
      response =
          http.send(
              HttpRequest.newBuilder(uri)
                  .timeout(Duration.ofSeconds(120))
                  .header("Content-Type", "application/json")
                  .header("Authorization", "Bearer " + token)
                  .header("X-Correlation-ID", Json.str(request, "correlationId"))
                  .POST(HttpRequest.BodyPublishers.ofString(Json.write(request)))
                  .build(),
              HttpResponse.BodyHandlers.ofString());
    } catch (java.net.http.HttpTimeoutException e) {
      throw assistTimeout();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw assistTimeout();
    } catch (Exception e) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "PROVIDER_UNAVAILABLE",
          "Không kết nối được dịch vụ AI; vẫn có thể tạo định nghĩa thủ công.");
    }
    if (response.body().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 1048576)
      throw invalidDraft();
    Map<String, Object> body;
    try {
      body = Json.read(response.body());
    } catch (Exception e) {
      throw invalidDraft();
    }
    if (response.statusCode() == 200) return body;
    String reason = Json.str(Json.map(body.get("error")), "code");
    if (response.statusCode() == 504 || reason.equals("PROVIDER_TIMEOUT")) throw assistTimeout();
    if (reason.equals("PROVIDER_UNAVAILABLE") || reason.equals("RATE_LIMITED"))
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "PROVIDER_UNAVAILABLE",
          "Model AI đang bận hoặc không kết nối được; vẫn có thể tạo định nghĩa thủ công.");
    if (reason.equals("INSUFFICIENT_CONTEXT"))
      throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          "INSUFFICIENT_CONTEXT",
          "Cấu trúc bảng quá lớn hoặc thiếu để AI gợi ý; hãy thu hẹp dataset.");
    throw invalidDraft();
  }

  private static ApiException assistTimeout() {
    return new ApiException(
        HttpStatus.GATEWAY_TIMEOUT,
        "PROVIDER_TIMEOUT",
        "Model AI không trả lời kịp; vẫn có thể tạo định nghĩa thủ công.");
  }

  private static ApiException invalidDraft() {
    return new ApiException(
        HttpStatus.BAD_GATEWAY,
        "INVALID_MODEL_RESPONSE",
        "Model trả về bản nháp không hợp lệ; hãy thử lại hoặc tạo định nghĩa thủ công.");
  }

  static void validateCandidate(Map<String, Object> body) {
    Set<String> fields =
        Set.of(
            "sql",
            "explanation",
            "assumptions",
            "selectedMetrics",
            "selectedDimensions",
            "chartRecommendation",
            "confidence",
            "model");
    if (!body.keySet().equals(fields)
        || !(body.get("confidence") instanceof Number confidence)
        || !Double.isFinite(confidence.doubleValue())
        || confidence.doubleValue() < 0
        || confidence.doubleValue() > 1) throw invalidCandidate();
    for (String field : List.of("sql", "explanation", "model")) {
      int bound = field.equals("sql") ? 100000 : field.equals("model") ? 500 : 10000;
      if (!(body.get(field) instanceof String text)
          || text.length() > bound
          || (!field.equals("explanation") && text.isBlank())) throw invalidCandidate();
    }
    for (String field : List.of("assumptions", "selectedMetrics", "selectedDimensions")) {
      if (!(body.get(field) instanceof List<?> values)
          || values.size() > 100
          || values.stream()
              .anyMatch(value -> !(value instanceof String text) || text.length() > 10000))
        throw invalidCandidate();
    }
    if (!(body.get("chartRecommendation") instanceof Map<?, ?> chart)
        || !(chart.get("type") instanceof String type)
        || type.isBlank()
        || type.length() > 40) throw invalidCandidate();
  }

  private static ApiException invalidCandidate() {
    return new ApiException(HttpStatus.BAD_GATEWAY, "LLM_ERROR", "Phản hồi bộ xử lý sai contract.");
  }

  public Map<String, Object> generate(Map<String, Object> request, String mode) {
    String base = env.getProperty("PYTHON_AI_URL", "");
    String token = env.getProperty("PYTHON_AI_TOKEN", "");
    if (base.isBlank() || token.length() < 32)
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "LLM_ERROR", "Python AI service chưa được cấu hình.");
    try {
      URI uri = URI.create(base + "/internal/v1/text-to-sql");
      if (!Set.of("http", "https").contains(uri.getScheme()) || uri.getUserInfo() != null)
        throw new IllegalArgumentException();
      var response =
          http.send(
              HttpRequest.newBuilder(uri)
                  .timeout(Duration.ofSeconds(QueryDeadline.seconds(55)))
                  .header("Content-Type", "application/json")
                  .header("X-Execution-Mode", mode)
                  .header("Authorization", "Bearer " + token)
                  .header("X-Correlation-ID", Json.str(request, "correlationId"))
                  .POST(HttpRequest.BodyPublishers.ofString(Json.write(request)))
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      if (response.body().length() > 1048576)
        throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_ERROR", "Phản hồi AI vượt giới hạn.");
      var body = Json.read(response.body());
      if (response.statusCode() != 200) {
        var error = Json.map(body.get("error"));
        String reason = Json.str(error, "code");
        if (reason.equals("AMBIGUOUS_DATE_ROLE"))
          throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              "INSUFFICIENT_CONTEXT",
              "Chưa xác định được kỳ hoặc cột ngày. Hãy nêu rõ mốc thời gian và cột ngày cần lọc.");
        if (reason.equals("QUESTION_CONSTRAINT_MISMATCH"))
          throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              "SQL_VALIDATION_ERROR",
              "SQL do model sinh chưa giữ đúng bộ lọc, kỳ báo cáo hoặc mức chi tiết đã yêu cầu.");
        if (Set.of("INSUFFICIENT_CONTEXT", "UNSUPPORTED_QUESTION", "LOW_CONFIDENCE")
            .contains(reason))
          throw new ApiException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              reason,
              switch (reason) {
                case "INSUFFICIENT_CONTEXT" ->
                    "Dataset chưa cung cấp đủ schema hoặc ngữ nghĩa để trả lời câu hỏi này.";
                case "UNSUPPORTED_QUESTION" ->
                    "Câu hỏi nằm ngoài dữ liệu hoặc khả năng truy vấn an toàn của dataset hiện"
                        + " tại.";
                default -> "Model chưa tạo được SQL đủ tin cậy; hãy nêu rõ bảng, cột hoặc chỉ số.";
              });
        if (reason.equals("INVALID_MODEL_RESPONSE"))
          throw new ApiException(
              HttpStatus.BAD_GATEWAY,
              "LLM_ERROR",
              "Model có phản hồi nhưng SQL hoặc metadata không đạt kiểm tra an toàn.");
        if (reason.equals("PROVIDER_UNAVAILABLE"))
          throw new ApiException(
              HttpStatus.SERVICE_UNAVAILABLE,
              "LLM_ERROR",
              "Không kết nối được model provider đã cấu hình cho dịch vụ AI.");
        if (response.statusCode() == 504)
          throw new ApiException(
              HttpStatus.GATEWAY_TIMEOUT,
              "QUERY_TIMEOUT",
              "Model không trả lời trong thời gian giới hạn.");
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "LLM_ERROR", "Dịch vụ AI không xử lý được câu hỏi.");
      }
      validateCandidate(body);
      return body;
    } catch (ApiException e) {
      throw e;
    } catch (java.net.http.HttpTimeoutException e) {
      throw new ApiException(
          HttpStatus.GATEWAY_TIMEOUT, "QUERY_TIMEOUT", "Dịch vụ AI hết thời gian xử lý.");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(
          HttpStatus.GATEWAY_TIMEOUT, "QUERY_TIMEOUT", "Yêu cầu truy vấn đã dừng.");
    } catch (Exception e) {
      throw new ApiException(
          HttpStatus.BAD_GATEWAY, "LLM_ERROR", "Không kết nối được Python AI service.");
    }
  }
}
