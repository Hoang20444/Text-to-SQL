# Shared Contract Baseline (Sprint 1 – Sprint 8)

Tài liệu quy ước giao tiếp chung giữa 3 thành viên (`Frontend`, `Backend`, `AI & Data`):

1. [Domain](domain.md): Mô hình dữ liệu chung (`Warehouse`, `Dataset`, `Query`, `Result`, `Chart`, `Pagination`) và bộ mã enum `POSTGRESQL`, `MYSQL`, `SQL_SERVER`.
2. [Semantic Model](semantic-model.md): Cấu trúc ngữ cảnh (`semanticContext`) Backend gửi sang dịch vụ Python AI.
3. [Java ↔ Python](java-python.md): Hợp đồng giao tiếp nội bộ `/internal/v1/text-to-sql`, xác thực `PYTHON_AI_TOKEN`, `X-Correlation-ID`, header `X-Processing-Time-Ms`, `/internal/v1/diagnostics` (Sprint 7), tối ưu Ollama + AST table guard + Top-N tie-break (Sprint 8).
4. [Semantic Planner](semantic-planner.md): Hợp đồng lập kế hoạch ngữ nghĩa nội sinh `/internal/v1/semantic-plan` (`wren-core-py`), kiểm tra lineage bảng vật lý và nén SQL an toàn cho 3 phương ngữ.
5. [Semantic Workbench, Knowledge & Pipelines](semantic-workbench.md): Hợp đồng biên dịch mô hình nghiệp vụ (`/internal/v1/business-validate`, `/internal/v1/business-plan`), trợ lý nháp ngữ nghĩa (`/internal/v1/semantic-assist`), kho tri thức vector (`/internal/v1/knowledge/{action}`), hỏi nối tiếp/biểu đồ (Sprint 3–4) và trình biên dịch công thức pipeline (`/internal/v1/transform-plan`, Sprint 6).
6. [Model Providers](model-providers.md): Hợp đồng cấu hình mô hình AI (`OLLAMA` nội bộ & `ONLINE` OpenAI-compatible), mã hóa khóa API và endpoint `/internal/v1/model-provider/status`.
7. [File Ingestion](file-ingestion.md): Hợp đồng nạp file đa định dạng (`/api/v1/warehouse/ingestion/files*`) và parser nội bộ (`/internal/v1/parse`, `/health`, `/internal/v1/diagnostics`) cùng quy tắc `nla_import`.
8. [Data Quality & Inference Admission](data-quality.md): Hợp đồng 6 quy tắc kiểm định chất lượng dữ liệu (`/datasets/{id}/quality/*`) và điều tiết hàng đợi suy luận LLM (`LLM_MAX_CONCURRENT_REQUESTS`, `LLM_ADMISSION_TIMEOUT_MS`).
9. [Readiness & Evaluation](readiness.md): Quy chuẩn đánh giá tự động song ngữ trên 3 hệ CSDL, admission đồng thời và bằng chứng nghiệm thu (Sprint 7–8).
10. [Public API](public-api.md): Hợp đồng REST API `/api/v1/*` giữa giao diện React và Java Backend.
11. [Errors](errors.md): Bảng mã lỗi HTTP và trạng thái truy vấn chuẩn hóa toàn hệ thống.
12. [Examples](examples/): Bộ file JSON mẫu (bao gồm [file-upload.json](examples/file-upload.json)) dùng chung cho kiểm thử độc lập ở cả 3 tầng `FE`, `BE`, `AI`.
13. [Final Acceptance & Defense Guide](../final-acceptance-and-defense-guide.md): Báo cáo nghiệm thu 3 hệ CSDL (Sprint 1–8), kịch bản demo đầu-cuối 8 bước và bộ câu hỏi Q&A bảo vệ dự án.

14. [Monthly Report](monthly-report.md) mô tả API báo cáo tháng, phép phân rã, dấu vết SQL thực thi và diễn giải từ snapshot.

15. [Visualization Levels](visualization-levels.md) mô tả 22 biểu đồ, cấu trúc dữ liệu và điều kiện vẽ cho Level 1–3.

16. [Visualization Audit](visualization-audit.md) ghi nhận baseline, thư viện vẽ, ví dụ chính thức và các kiểm tra riêng của từng kiểu.

17. [Visualization Gallery Review](visualization-gallery-review.md) đối chiếu thiết kế, kiểm định dữ liệu và thay đổi của cả 22 kiểu với các gallery kỹ thuật.
