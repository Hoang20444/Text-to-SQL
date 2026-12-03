# Natural Language Analytics Warehouse (Multi-Warehouse Text-to-SQL)

Nền tảng trợ lý phân tích dữ liệu đa kho (`PostgreSQL`, `MySQL`, `SQL Server`) bằng ngôn ngữ tự nhiên (Tiếng Việt / Tiếng Anh), phát triển theo lộ trình Agile Scrum 8 Sprints cho nhóm 3 thành viên (`Frontend`, `Backend`, `AI & Data`).

- **Tài liệu Kế hoạch & Product Backlog 8 Sprints**:
  - [Project_Agile_Backlog_8_Sprints.docx](docs/Project_Agile_Backlog_8_Sprints.docx)
  - [Project_Agile_Backlog_8_Sprints.xlsx](docs/Project_Agile_Backlog_8_Sprints.xlsx)
- **Đặc tả Hợp đồng API chung (`v1.0` – Sprint 8)**: [docs/contracts/README.md](docs/contracts/README.md)
- **Báo cáo Nghiệm thu 3 Hệ CSDL & Kịch bản Demo/Q&A**: [docs/final-acceptance-and-defense-guide.md](docs/final-acceptance-and-defense-guide.md)

## Kiến trúc Tổng thể

```text
React (frontend/) → Java Spring Boot (backend/) → Python AI Service (ai-service/)
                               ↓                               ↓
              PostgreSQL / MySQL / SQL Server      Ollama Local / OpenAI-Compatible API
```

- **Frontend (`frontend/`)**: Ứng dụng giao diện React + TypeScript + Vite (chỉ giao tiếp với Java Backend).
- **Backend (`backend/`)**: Trung tâm xác thực OIDC (`Keycloak`), quản lý Metadata DB, mã hóa cấu hình Model Provider, kiểm duyệt SQL và thực thi chỉ đọc.
- **AI Service (`ai-service/`)**:
  - **Sprint 1**: Xác thực nội bộ `PYTHON_AI_TOKEN`, schema nghiêm ngặt không nhận mật khẩu CSDL, sinh SQL mẫu chuẩn (`DETERMINISTIC`) trên 3 hệ CSDL.
  - **Sprint 2**: Thu gọn ngữ cảnh lược đồ vật lý & giữ đường nối `JOIN` ngắn nhất (`schema_relevance.py`, `SemanticContextSelector`), hậu kiểm câu lệnh SQL ứng viên cho 3 phương ngữ, kết nối bất đồng bộ với **Ollama cục bộ (`qwen3:4b`)** & **OpenAI-compatible API** (`model_provider.py`, `OpenAICompatibleModelClient`).
  - **Sprint 3**: Lập kế hoạch ngữ nghĩa nội sinh bằng SDK `wren-core-py` / `wren-engine` (`semantic_planner.py`, `/internal/v1/semantic-plan`), biên dịch mô hình nghiệp vụ & kiểm tra quan hệ fan-out (`wren.nla_business.BusinessCompiler`, `/internal/v1/business-validate`, `/internal/v1/business-plan`), trợ lý nháp ngữ nghĩa (`semantic_assist.py`, `/internal/v1/semantic-assist`) và kiểm định phép tổng hợp + tự sửa có giới hạn (`candidate_validation.py`).
  - **Sprint 4**: Kho tri thức vector bền vững bằng `WrenMemory` / LanceDB + Ollama embeddings (`knowledge.py`, `/internal/v1/knowledge/{action}`) với truy xuất kết hợp khi `KNOWLEDGE_ENABLED=true`, hỗ trợ câu hỏi tiếng Việt không dấu giữ bảng cầu nối khóa ngoại, ngữ cảnh hỏi nối tiếp (`Previous question context` / `Follow-up question`) và căn chỉnh `chartRecommendation` theo alias `SELECT`.
  - **Sprint 6**: Trình biên dịch công thức biến đổi 4 tầng pipeline (`wren.nla_transform.TransformCompiler`, `/internal/v1/transform-plan`) và bộ điều tiết hàng đợi suy luận LLM có ngân sách thời gian tổng (`inference_admission.py`, `LLM_MAX_CONCURRENT_REQUESTS`, `LLM_ADMISSION_TIMEOUT_MS`).
  - **Sprint 7**: Bộ đề đánh giá chuẩn trên 3 hệ CSDL (`data/evaluation/suites.json`, `chinook-core` 48 câu, `chinook-analytics` 50 câu phân tích/nối tiếp/câu bẫy, `synthetic-support` 36 câu), truy vết model provenance + header `X-Processing-Time-Ms` và endpoint chẩn đoán vận hành (`/health`, `/internal/v1/diagnostics`).
  - **Sprint 8**: Tối ưu Top-N tie-break tiếng Việt/Anh và chặn cột ID thừa khi có `"only"`/`"chỉ lấy"` (`candidate_validation.py`), nén ngữ cảnh Ollama (`compact_ollama_context`, `OLLAMA_NUM_CTX=4096`), AST table allowlist & bộ kiểm thử chống prompt injection / payload bounds (`ai-service/tests/test_security_and_limits.py`).
- **File Parser Service (`file-service/`) — Sprint 5 (`T-5.3.1`)**: Dịch vụ Python nội bộ (`/health`, `/internal/v1/parse`, `FILE_SERVICE_TOKEN` tối thiểu 32 ký tự) đọc an toàn 13 định dạng (`CSV`, `TSV`, `TXT`, `JSON`, `JSONL`, `NDJSON`, `XLSX`, `Parquet`, `Arrow`, `Feather`, `IPC`, `ORC`, `Avro`), chuẩn hóa tên cột SQL giữ `sourceName`, suy luận kiểu toàn file (`STRING | BIGINT | DECIMAL | BOOLEAN | DATE | TIMESTAMP`), kiểm soát giới hạn tài nguyên & chặn macro/formula/zip-bomb.
- **Hạ tầng & Dữ liệu mẫu (`infra/`, `data/`)**: Docker Compose cho 3 hệ CSDL + Keycloak OIDC, nạp dữ liệu mẫu Chinook chỉ đọc `nla_reader`, vùng dữ liệu nhập cô lập `nla_import` (`nla_importer`) + bảng ánh xạ kiểu dữ liệu chéo 3 hệ (`data/scripts/type_mapping.py`), tài khoản `nla_writer` + 4 bảng pipeline (`data/scripts/provision_pipeline.py`), bộ dữ liệu đa lĩnh vực (`data/scripts/reconcile_ingestion.py`), bộ dữ liệu lỗi kiểm định chất lượng 6 quy tắc (`data/scripts/quality_checks.py`), kiểm chứng đáp án bộ đề Evaluation 3 hệ CSDL (`data/scripts/verify_evaluation_corpus.py`) và tiện ích chuyển đổi hồ sơ `Ollama` / `Online` (`infra/local/ollama.py`).

## Hướng dẫn Khởi chạy & Kiểm thử Nhanh (Sprint 1 – Sprint 8 — AI & Data)

### 1. Khởi tạo, nạp Chinook, vùng nhập `nla_import` và hạ tầng pipeline `nla_writer` trên 3 hệ CSDL

```bash
python data/scripts/docker_chinook.py init
python data/scripts/docker_chinook.py up
python data/scripts/docker_chinook.py status
python data/scripts/docker_chinook.py provision
python data/scripts/docker_chinook.py provision-import
python data/scripts/provision_pipeline.py --verify
```

### 1b. Chạy toàn bộ ứng dụng bằng Docker Compose (T-8.3.2)

Sau bước 1 (CSDL đã chạy và đã provision), dựng Keycloak rồi chạy backend, AI service, file service và frontend trong container:

```bash
python infra/local/oidc.py init                     # Keycloak :8180 + .local/oidc/backend.env
python infra/local/ollama.py activate --model qwen2.5-coder:7b   # tùy chọn, mặc định cũng là model này
python infra/local/compose.py up                    # sinh .local/compose-app/*.env, build và chờ healthy
python infra/local/compose.py status                # xem trạng thái; logs để xem log; down để dừng
```

- Giao diện: http://127.0.0.1:4173 (nginx phục vụ SPA và proxy `/api` tới backend). API trực tiếp: http://127.0.0.1:8085/api/v1/health.
- CSDL, Keycloak và Ollama vẫn chạy trên máy host. Container truy cập chúng qua `host.docker.internal` với cùng port đã publish. Warehouse đã đăng ký với host `127.0.0.1` được backend route bằng `NLA_WAREHOUSE_HOST_ROUTES`, còn allowlist vẫn kiểm theo host đã đăng ký.
- `compose.py` chỉ đọc `.local/docker.env`, `.local/oidc/backend.env` và `.local/compose-app/ollama.env`, rồi ghi env riêng cho từng container (quyền 600, không in giá trị). Không có secret trong Git hoặc trong image.
- Container chạy user không phải root, root filesystem chỉ đọc, `cap_drop: ALL`. Healthcheck backend gọi `GET /api/v1/health` (liveness tối thiểu, không cần token).
- Backend container dùng chung metadata DB `nla_metadata` với backend chạy local. Port 8085/4173 không trùng 8080/5173 của chế độ dev.

### 2. Chạy toàn bộ bộ kiểm thử tự động Sprint 1 – Sprint 8

```bash
python -m venv ai-service/.venv
ai-service/.venv/Scripts/pip install -r ai-service/requirements-dev.txt
python -m venv file-service/.venv
file-service/.venv/Scripts/pip install -r file-service/requirements.txt

ai-service/.venv/Scripts/pytest ai-service infra/local/test_llm_profile.py -v
file-service/.venv/Scripts/pytest file-service data/scripts -v
ai-service/.venv/Scripts/python data/scripts/verify_sprint1_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint2_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint3_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint4_ai.py
file-service/.venv/Scripts/python data/scripts/verify_sprint5_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint6_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint7_ai.py
ai-service/.venv/Scripts/python data/scripts/verify_sprint8_ai.py
```

### CI trên GitHub Actions

File `.github/workflows/ci.yml` chạy khi mở hoặc cập nhật PR vào `main`/`develop` (hoặc bấm chạy tay ở tab Actions). Push lên nhánh thường không chạy CI. Mỗi lần chạy kiểm tra đủ cả 3 phần:

| Job | Thư mục | Kiểm tra |
|---|---|---|
| Backend | `backend/` | Google Java Format, `mvn test` (Testcontainers PostgreSQL/MySQL/SQL Server) |
| Frontend | `frontend/` | Prettier, `npm run build` (gồm kiểm tra TypeScript), `npm test` |
| AI service & File service | `ai-service/`, `file-service/`, `data/scripts/`, `infra/local/` | Black, isort, `pytest ai-service infra/local/test_llm_profile.py` & `pytest file-service data/scripts` |

Format trước khi mở PR để CI không báo lỗi:

```bash
cd backend && mvn com.spotify.fmt:fmt-maven-plugin:2.25:format
cd frontend && npm run format
python -m isort ai-service file-service data/scripts && python -m black .
```

### 3. Chạy dịch vụ AI kết nối với Ollama cục bộ (`qwen3:4b`)

```powershell
# Kích hoạt cấu hình Ollama cục bộ (.local/compose-app/ollama.env)
python infra/local/ollama.py activate --model qwen3:4b

# Chạy trực tiếp ai-service kết nối tới Ollama (http://127.0.0.1:11434/v1)
$env:PYTHON_AI_TOKEN = "sprint2-local-ai-service-secret-token-32chars"
$env:LLM_PROVIDER_KIND = "OLLAMA"
$env:LLM_BASE_URL = "http://127.0.0.1:11434/v1"
$env:LLM_MODEL = "qwen3:4b"
$env:LLM_TIMEOUT_MS = "55000"
ai-service/.venv/Scripts/python -m uvicorn app:app --app-dir ai-service --host 127.0.0.1 --port 8000
```
