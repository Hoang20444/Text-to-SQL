# Java → Python internal API

The private native planning/rewrite call is defined separately in [semantic-planner.md](semantic-planner.md); Java invokes it on the AI SQL candidate before the mandatory Java AST guard.

`POST /internal/v1/text-to-sql`, Content-Type application/json. Private network + service token qua `Authorization: Bearer …` từ secret manager/env; không nhận credential warehouse. `X-Correlation-ID` trùng `correlationId` trong body; Java tạo ID khi public request chưa có. Không log service token.

## Request bắt buộc

```json
{
  "correlationId": "corr-demo-001",
  "warehouseId": "wh-demo-pg",
  "datasetId": "ds-commerce-pg",
  "sqlDialect": "POSTGRESQL",
  "question": "Tổng doanh thu theo khu vực?",
  "semanticContext": {
    "tables": [],
    "metrics": [],
    "dimensions": [],
    "relationships": [],
    "examples": [],
    "businessRules": [],
    "semanticVersion": "1.0.0",
    "schemaVersion": "1.0.0",
    "timezone": "Asia/Ho_Chi_Minh",
    "referenceTime": "2026-10-19T00:00:00Z"
  }
}
```

Ví dụ trên chỉ mô tả envelope: context rỗng phải bị từ chối, không là success fixture. [Fixture đầy đủ](examples/ai-request.json). Enum sqlDialect là một giá trị cụ thể, không chuỗi `POSTGRESQL | MYSQL | SQL_SERVER`. warehouseId/datasetId chỉ định danh; Python không dùng chúng để tìm credentials hay tự query.

### Câu hỏi nối tiếp (T-4.2.2 ↔ T-4.2.1)

Request không có field riêng cho hỏi nối tiếp. Khi public request có `followUpQueryId` hợp lệ, Java đặt vào `question` chuỗi theo định dạng AI đã chốt ở [semantic-workbench.md](semantic-workbench.md) §5:

```text
Previous question context: Doanh thu theo quốc gia?; Chỉ năm 2024
Follow-up question: Lấy top 5
```

Các câu trước là câu người dùng gõ trong chuỗi (cũ → mới, nối bằng `"; "`), tổng cộng không quá 1000 ký tự; quy tắc cắt và lỗi ở [domain.md](domain.md#query-request). Không gửi SQL, dòng kết quả hay queryId của câu trước. Python bỏ nhãn khi chọn bảng/tra kho tri thức và vẫn trả candidate đầy đủ cho câu mới; candidate qua đủ kiểm tra Python và guard Java như mọi câu hỏi.

## Response 200

```json
{
  "sql": "SELECT region, SUM(net_amount) AS total_revenue FROM analytics.fact_sales GROUP BY region",
  "explanation": "Tổng doanh thu thuần theo từng khu vực.",
  "assumptions": [],
  "selectedMetrics": ["total_revenue"],
  "selectedDimensions": ["region"],
  "chartRecommendation": {
    "type": "bar",
    "title": "Doanh thu theo khu vực",
    "x": "region",
    "series": [{"column": "total_revenue", "label": "Doanh thu"}]
  },
  "confidence": 0.9,
  "model": "configured-provider-model"
}
```

Tất cả tám field response bắt buộc. Arrays có thể rỗng. SQL nonempty, một read-only SELECT/CTE SELECT; không markdown fence. Confidence [0,1] dựa trên mức độ xác định được bảng, cột và ý nghĩa câu hỏi. Java kiểm tra metric/dimension tham chiếu và đối chiếu đề xuất biểu đồ với cột kết quả thực tế. Response là candidate cần qua bộ kiểm tra SQL độc lập trước khi chạy.

`chartRecommendation` dùng các kiểu và alias theo [ChartSpec](domain.md#chartspec). Với model qua API, phần đề xuất bị thiếu, sai cấu trúc, có type ngoài danh mục hoặc tham chiếu tên không tồn tại trong metadata/output được chuyển thành table. Quy tắc tương thích dành cho đề xuất cơ bản còn có cơ chế sửa alias bên dưới. Các đề xuất mở rộng chỉ là gợi ý trình bày và không phát sinh thêm lần gọi model.

## Lỗi, timeout, limits baseline

Error envelope thống nhất [errors.md](errors.md). Python: 422 cho INSUFFICIENT_CONTEXT, UNSUPPORTED_QUESTION, LOW_CONFIDENCE; 502 cho INVALID_MODEL_RESPONSE, SQL_DIALECT_ERROR; 503 PROVIDER_UNAVAILABLE; 504 PROVIDER_TIMEOUT; 401/403 cho service auth. Java map provider errors thành public LLM_ERROR hoặc QUERY_TIMEOUT, giữ reasonCode an toàn trong details. Không traceback/provider payload/secret tới Java/browser.

Baseline vận hành để C0 kiểm tra: question max 1000 ký tự; internal request max 1 MiB; context budget 12k tokens (cấu hình theo provider và dành chỗ output); configured provider timeout tối đa 55s; AI candidate generation chia sẻ tối đa 50s giữa inference admission và một lần correction; Java internal call tối đa 55s; warehouse statement timeout 15s; query HTTP deadline 60s; FE request timeout 65s. Java áp tổng deadline để mọi stage không vượt 60s. Không retry warehouse query hoặc provider/network failures tự động. Riêng candidate model có lỗi ngữ nghĩa GROUP BY được phép tối đa một lần model correction theo policy dưới đây; không tạo history hay thực thi warehouse hai lần. Giới hạn không là cam kết latency.

Implementation context hiện giới hạn **toàn bộ request body UTF-8** bằng `LLM_REQUEST_MAX_BYTES` (mặc định 48.000 bytes), gồm system prompt, response schema và user/context JSON. Đây không phải phép đếm chính xác 12k tokens của một model. `LLM_CONTEXT_CHARS` cũ không còn điều khiển selector; khi nâng checkout cần chuyển cấu hình sang tên mới. Model-specific token accounting và phần dự trữ output cần đối chiếu với provider khi cấu hình model thật; chưa có bằng chứng nghiệm thu token budget chỉ từ giới hạn bytes. Selector dùng tối đa năm few-shot cùng dialect, giữ context cần thiết và trả lỗi nếu phần đó không vừa, không cắt object hoặc silently fallback.

OpenAICompatibleModelClient ưu tiên thực hiện trước; model/base URL/key/timeout cấu hình server. DeterministicModelClient offline nhận cùng request/response, support đủ ba dialect và nhiều domain qua templates/fixtures semantic, chỉ chấp nhận pattern được khai báo; unsupported phải báo lỗi, không bịa SQL. Không fallback deterministic khi API lỗi. Local inference có thể dùng cùng abstraction, training xem hướng mở rộng.


## Bounded aggregate correction

Model output is checked with SQLGlot scope/aggregate analysis before Java receives it. A normal aggregate cannot mix ungrouped projected/HAVING/ORDER expressions; CTEs/subqueries are checked independently and valid window aggregates remain distinct from regular grouping. The validator never inserts GROUP BY or rewrites the requested business grain automatically.

An aggregate-grain failure, a mismatch between a recognized basic chart alias and selected outputs, or replacement of an explicitly requested physical SUM/AVG with another measure permits one correction request to the same configured model. The same single correction may be used when the model explicitly returns `LOW_CONFIDENCE` for a request naming exactly one authorized physical table, one numeric column, one SUM/AVG operation, and, when temporal grouping is requested, one exact date/time column. This retry applies only to requests with fully resolved physical identifiers. Java receives at most one candidate, and at most two model requests occur within one 50-second generation budget. Each correction preserves the authorized question, context and dialect, with a bounded diagnostic. Invalid SQL authorization or schema checks, provider failures, malformed SQL candidate fields, a second low-confidence answer and timeouts end generation. Every corrected response must pass the same SQL checks and aggregation validation. Deterministic mode uses saved examples without calling a model. Java still plans, guards and executes the final candidate once.

### Explicit question requirements

The provider prompt includes `questionConstraints` when the question has a recognizable calendar year or numeric month/year, a literal value list bound to a named physical string column, a raw-observation request, an explicit request for no SQL row limit, or a named output required to be DATE. Calendar checks recognize an exact half-open filter or matching year and month predicates. A role may be inferred when exactly one temporal column is available. If several roles remain plausible, Python returns `AMBIGUOUS_DATE_ROLE` and Java requests clarification using `INSUFFICIENT_CONTEXT`.

SQLGlot compares the candidate with those requirements before Java receives it. A recognized omission can use the same correction budget as the aggregate check. Repeated omission returns `QUESTION_CONSTRAINT_MISMATCH`, mapped to `SQL_VALIDATION_ERROR` before warehouse execution. This check covers simple predicates and single-source projections over CTEs and derived tables. Comparative periods, arbitrary business vocabulary, timezone conversions and multi-source query equivalence remain outside its proof. A request for all matching rows still respects the platform snapshot bounds.

Khi câu hỏi yêu cầu duy nhất một biểu đồ phân tích cụ thể, Python bổ sung hợp đồng cột của kiểu đó vào prompt. Ví dụ, Combo nhận cột và đường theo thứ tự, Bubble cần tọa độ và kích thước, còn Bump giữ số gốc để frontend tính hạng theo kỳ. Dịch vụ vẫn trả một ứng viên SQL qua kiểm tra hiện có. Java đối chiếu metadata với snapshot và frontend có thể gán lại kiểu người dùng yêu cầu khi cột thực tế đủ điều kiện. [Kết quả đối chiếu sáu truy vấn phức tạp](../evidence/visualization/ollama-complex.md).

## Cấu hình provider theo request

Theo [model-providers](model-providers.md), Input generation/semantic-assist có optional trusted `modelConfig` tách khỏi semanticContext và prompt. Chỉ Java đã authorize/resolve profile mới gửi key private; Python dùng ContextVar theo request và reset sau lỗi/thành công, không sửa os.environ. Candidate giữ tám field; `model` phản ánh envelope.model thực từ provider nếu có (được kiểm tra giới hạn/secret echo), fallback configured name khi provider không báo. DETERMINISTIC không gọi model hoặc dùng cấu hình này. Status endpoint private chỉ trả environment metadata an toàn, không key. Online profile hiện có không được gọi khi nghiệm thu local.

## Truy vết, độ trễ & chẩn đoán vận hành (Sprint 7 — `T-7.2.3`, `T-7.3.3`)

- **Header truy vết phản hồi**: Mọi endpoint trên `ai-service` (bao gồm cả phản hồi lỗi có kiểm soát) đều đính kèm header `X-Processing-Time-Ms` (độ trễ xử lý thực tế theo mili-giây) và trả lại `X-Correlation-ID` đã làm sạch ký tự điều khiển (`<= 100` ký tự ASCII in được). Thân JSON của `Candidate` giữ nguyên đúng 8 trường để đảm bảo tương thích với Jackson strict deserialization phía Java.
- **`GET /health`**: Liveness check không xác thực cho container (`{"status": "ok"}`).
- **`POST /internal/v1/diagnostics`**: Xác thực giống `/internal/v1/text-to-sql` (`Authorization: Bearer <PYTHON_AI_TOKEN>`, `X-Correlation-ID` khớp `correlationId` trong JSON body `{correlationId, probeProvider?: boolean}`). Trả về `{status: "UP" | "DEGRADED", provider: {configured, kind, host, model, reachable}, vectorDb: {enabled, engine, ready, embeddingModel}, queue: {configured, maxConcurrent, admissionTimeoutMs, activeRequests, waitingRequests, availableSlots}}` — tuyệt đối không lộ URL đầy đủ chứa path nhạy cảm, mật khẩu hay API key.

## Tối ưu Ollama, kiểm tra bảng AST & an toàn Top-N (Sprint 8 — `T-8.1.1`, `T-8.2.2`)

- **Nén ngữ cảnh Ollama (`compact_ollama_context`) & `OLLAMA_NUM_CTX`**: Với `provider_kind == "OLLAMA"`, `provider_payload` loại bỏ mô tả/synonym rỗng, `foreignKeys` trùng lặp với `relationships`, nén response schema và đặt mặc định `OLLAMA_NUM_CTX=4096` để tối ưu độ trễ trên CPU/GPU cục bộ mà vẫn giữ đủ khóa chính và đường nối `JOIN`.
- **Kiểm tra bảng AST & chặn gài lệnh**: Mọi câu SQL ứng viên phải vượt qua `sqlglot` AST allowlist để đảm bảo không có cross-catalog qualifier (`catalog.schema.table`), không tham chiếu bảng ngoài `semanticContext.tables` (trừ bí danh CTE cục bộ), đồng thời chặn từ khóa/hàm nguy hiểm (`WAITFOR`, `INTO DUMPFILE`, `FOR SHARE`, `pg_terminate_backend`, `pg_ls_dir`, `query_to_xml`, `lo_export`).
- **Phân định đồng hạng song ngữ & kiểm soát `"only"` / `"chỉ lấy"`**: `validate_requested_key_order` hỗ trợ cả cú pháp tiếng Anh lẫn tiếng Việt (có dấu và không dấu) và từ chối nếu câu hỏi giới hạn cột trả về nhưng `SELECT` tự ý thêm khóa chính ngoài yêu cầu (kích hoạt đúng 1 vòng tự sửa có giới hạn).
