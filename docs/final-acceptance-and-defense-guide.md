# Báo cáo Nghiệm thu 3 Hệ CSDL & Kịch bản Demo / Q&A Bảo vệ Dự án (Sprint 1 – Sprint 8)

Tài liệu tổng hợp bằng chứng kiểm chứng kỹ thuật cho phần **AI & Data (`ai-service`, `file-service`, `data/`, `infra/`)** trên cả 3 hệ CSDL (`PostgreSQL`, `MySQL`, `SQL Server`) cùng kịch bản trình diễn đầu-cuối và bộ câu hỏi Q&A bảo vệ đồ án cho cả 3 vai trò (`Frontend`, `Backend`, `AI & Data`).

---

## 1. Ma trận Nghiệm thu Kỹ thuật 3 Hệ CSDL (`Sprint 1 – Sprint 8`)

| Sprint | Phạm vi trọng tâm | Bằng chứng xác thực 3 hệ (`POSTGRESQL` · `MYSQL` · `SQL_SERVER`) | Script kiểm chứng |
| :---: | :--- | :--- | :--- |
| **1** | Contract baseline, Chinook 3 DB & AI Determinism | Khởi tạo & đối chiếu row-count Chinook (11 bảng); xác thực `PYTHON_AI_TOKEN` (>=32 ký tự) & DTO 8 trường | `data/scripts/verify_sprint1_ai.py` |
| **2** | Schema Compaction, JOIN Path, Async Ollama/OpenAI | Giảm ngữ cảnh 32 -> 2 bảng giữ đường nối FK ngắn nhất; kiểm tra hậu kiểm SQL & `SQL_DIALECT_ERROR` | `data/scripts/verify_sprint2_ai.py` |
| **3** | `wren-core-py` / `BusinessCompiler` & Self-Correction | Biên dịch metric/dimension đa bảng, chặn fan-out, tự sửa tối đa 1 vòng khi sai grain/measure | `data/scripts/verify_sprint3_ai.py` |
| **4** | LanceDB Knowledge, Tiếng Việt không dấu & Nối tiếp | Chỉ mục/truy xuất LanceDB (`embeddinggemma:300m`), ghép ngữ cảnh `Previous question context` & `chartRecommendation` | `data/scripts/verify_sprint4_ai.py` |
| **5** | `file-service` 13 định dạng & `nla_import` | Đọc streaming 13 định dạng (CSV/TSV/TXT/JSON/NDJSON/XLSX/Parquet/Arrow/Feather/IPC/ORC/Avro), chặn XXE/formula/zip-bomb & đối soát ghi `nla_import` | `data/scripts/verify_sprint5_ai.py` |
| **6** | Pipeline 4 tầng `nla_writer`, 6 Rules & Admission | Biên dịch `TransformCompiler` 4 tầng (`raw`/`staging`/`warehouse`/`mart`), kiểm đếm 6 quy tắc chất lượng trên dữ liệu lỗi thật & điều tiết queue suy luận | `data/scripts/verify_sprint6_ai.py` |
| **7** | 3 Bộ đề Evaluation (134 câu/hệ), Trace & Diagnostics | Thực thi sống **84 truy vấn ground-truth SQL** (`chinook-core` 44 + `chinook-analytics` 40) khớp kết quả **100%** trên cả 3 DB Docker; header `X-Processing-Time-Ms`; `/internal/v1/diagnostics` | `data/scripts/verify_sprint7_ai.py` |
| **8** | Top-N Tie-Break Việt/Anh, Nén Prompt Ollama & Bảo mật | Chặn cột ID thừa khi có `"only"`/`"chỉ lấy"`, hỗ trợ tie-break tiếng Việt, nén ngữ cảnh Ollama (`OLLAMA_NUM_CTX=4096`), AST table allowlist & `nla_reader` chặn DML trên 3 DB | `data/scripts/verify_sprint8_ai.py` |

---

## 2. Kịch bản Demo Đầu–Cuối (8 Bước)

> **Chuẩn bị trước giờ Demo:**
> 1. Bật Docker Compose cho 3 hệ CSDL + Keycloak OIDC (`python data/scripts/docker_chinook.py up && python data/scripts/docker_chinook.py status`).
> 2. Kích hoạt Ollama cục bộ (`python infra/local/ollama.py activate --model qwen3:4b`).
> 3. Khởi động `ai-service`, `file-service`, Java `backend` và React `frontend`.

1. **Đăng nhập OIDC & Phân quyền (`Keycloak`)**: Đăng nhập qua Keycloak với vai trò `ADMIN`, kiểm tra `USER`/`VIEWER` bị từ chối khi gọi API quản trị kho hoặc sửa mô hình ngữ nghĩa.
2. **Kết nối Đa kho & Từ điển Dữ liệu**: Hiển thị 3 kết nối `PostgreSQL`, `MySQL`, `SQL Server` (đọc bằng tài khoản `nla_reader` chỉ đọc, tuyệt đối không trả credential về trình duyệt/AI).
3. **Ngữ nghĩa & Kho Tri thức Vector (`LanceDB`)**: Chọn Dataset Chinook, chạy `/internal/v1/semantic-plan` / `business-validate`, đánh chỉ mục tri thức và kiểm tra truy xuất câu hỏi mẫu song ngữ.
4. **Hỏi đáp Tiếng Việt & Vẽ Biểu đồ**:
   - Đặt câu hỏi tiếng Việt không dấu/có dấu (ví dụ: `"doanh thu theo quốc gia"` hoặc `"Top 5 khách hàng chi tiêu cao nhất, nếu bằng điểm sắp xếp theo customer_id tăng dần"`).
   - Trình bày SQL được biên dịch theo đúng phương ngữ kho đang chọn (`LIMIT` vs `TOP`), biểu đồ `bar`/`line`/`number`, độ trễ `X-Processing-Time-Ms`, model provenance thực tế và xuất CSV an toàn chống formula injection.
5. **Hỏi nối tiếp nhiều bước**: Gửi câu nối tiếp (`"chỉ lấy top 3"`), chứng minh hệ thống ghép `Previous question context` / `Follow-up question`, giữ đúng bảng gốc và trả SQL hợp lệ.
6. **Nạp File 13 Định dạng & Import SQL có Kiểm duyệt**:
   - Tải lên file CSV/Excel qua `file-service` (chứng minh suy luận kiểu toàn file và từ chối file chứa công thức Excel nguy hiểm `=CMD(...)`).
   - Xem preview kế hoạch Import SQL vào vùng cô lập `nla_import` (`nla_importer`), sau đó xác nhận thực thi bằng digest.
7. **Pipeline 4 tầng & Kiểm định Chất lượng 6 Quy tắc**: Chạy pipeline ghi 4 tầng (`raw` → `staging` → `warehouse` → `mart`) qua `nla_writer` và chạy bộ kiểm tra 6 quy tắc (`NOT_NULL`, `UNIQUE`, `ACCEPTED_VALUES`, `RANGE`, `PARENT_REFERENCE`, `FRESHNESS`).
8. **Bảng điểm Evaluation 3 Hệ & Giám sát Vận hành**: Mở kết quả đánh giá 3 bộ đề chuẩn (`chinook-core`, `chinook-analytics`, `synthetic-support` — 134 câu/hệ) và kiểm tra `/internal/v1/diagnostics` của cả `ai-service` và `file-service`.

---

## 3. Bộ Câu hỏi Q&A Bảo vệ Dự án (Theo 3 Vai trò)

### Dành cho AI & Data (`Hoang20444`)
- **Hỏi:** *Nếu LLM sinh ra câu lệnh độc hại như `DROP TABLE`, `SELECT * FROM information_schema.tables`, hoặc bịa bảng không tồn tại thì hệ thống chặn thế nào?*
  - **Đáp:** Có **3 lớp phòng thủ nối tiếp**: (1) `ai-service` lọc token cấm/hàm nguy hiểm (`pg_sleep`, `WAITFOR`, `OPENROWSET`, `FOR SHARE`, `INTO OUTFILE`) và dùng `sqlglot` phân tích AST kiểm tra mọi `exp.Table` phải thuộc allowlist bảng được cấp quyền trong `semanticContext` (không cho phép cross-catalog `master.dbo.*` hay `pg_shadow`); (2) Java `SqlGuard` phân tích AST độc lập trước khi chạy JDBC; (3) Kết nối DB thực thi bằng tài khoản `nla_reader` chỉ có quyền `SELECT`.
- **Hỏi:** *Tại sao phải nén ngữ cảnh cho Ollama (`compact_ollama_context`) và nâng `OLLAMA_NUM_CTX` lên 4096?*
  - **Đáp:** Schema nhiều bảng kèm mô tả rỗng, `foreignKeys` lặp lại và JSON Schema chi tiết đẩy prompt lên rất lớn, làm mô hình cục bộ (`qwen3:4b`) tốn thời gian xử lý hoặc vượt `num_ctx`. Nén chỉ giữ trường không rỗng và schema rút gọn giúp giảm >35% số byte gửi đi mà vẫn giữ đủ khóa chính, quan hệ JOIN và quy tắc nghiệp vụ.
- **Hỏi:** *Làm sao xử lý bài toán Top-N bị gộp nhầm người trùng tên hoặc dư cột ID?*
  - **Đáp:** `candidate_validation.py` kiểm tra AST của outer aggregate: khi câu hỏi nêu khóa phân định đồng hạng (Anh hoặc Việt), SQL bắt buộc `GROUP BY` cả khóa chính lẫn tên hiển thị và `ORDER BY` đúng thứ tự sau chỉ số xếp hạng; nếu câu hỏi giới hạn `"only"`/`"chỉ lấy"` mà SELECT lại chọn thêm khóa chính thì hệ thống kích hoạt đúng 1 vòng tự sửa có giới hạn (`InvalidAggregation`).

### Dành cho Backend (`Java Spring Boot`)
- **Hỏi:** *Tại sao React không gọi trực tiếp sang Python AI, và làm sao Java đảm bảo không lộ khóa API/mật khẩu DB?*
  - **Đáp:** Java làm cổng kiểm soát duy nhất: xác thực OIDC JWT (Keycloak), kiểm tra quyền theo Warehouse/Dataset, lưu khóa LLM bằng AES-GCM (không bao giờ trả về FE hay ghi log), quản lý deadline tổng 60s (`admission` + inference + SQL execution) và kiểm duyệt lại SQL do Python trả về trước khi thực thi chỉ đọc.
- **Hỏi:** *Làm sao phân biệt quyền giữa truy vấn phân tích, import SQL và pipeline 4 tầng?*
  - **Đáp:** Tách 3 nhóm tài khoản CSDL: `nla_reader` (chỉ đọc cho query), `nla_importer` (chỉ ghi trong schema/database cô lập `nla_import`), và `nla_writer` (đọc nguồn đã đăng ký và ghi vào 4 tầng pipeline).

### Dành cho Frontend (`React + TypeScript`)
- **Hỏi:** *Giao diện xử lý thế nào khi kết quả có giá trị `NULL`, chuỗi dài, số lớn hoặc lỗi mất kết nối dịch vụ AI/DB?*
  - **Đáp:** Kết quả lấy 100% từ API thật qua phân trang snapshot tối đa 1000 dòng / 5 MiB; UI phân biệt rõ ô `NULL` với chuỗi trống, cắt gọn văn bản dài kèm xem thêm, render biểu đồ theo đúng danh sách loại an toàn (`table`, `number`, `bar`, `grouped-bar`, `line`, `area`, `pie`) khớp alias cột, và hiển thị Empty/Error State có `correlationId` khi kho hoặc AI tạm ngắt.
