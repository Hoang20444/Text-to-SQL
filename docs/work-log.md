# Nhật ký triển khai

## 2026-12-03 10:40 UTC+07 · Sprint 6 bổ sung · Backend · feat/sprint8-be

Commit `[T-6.3.1] docs(work-log): record the twenty-caller admission test` trên nhánh `feat/sprint8-be`.

- T-6.3.1 còn thiếu kịch bản "bắn 20 luồng đồng thời" như deliverable trong backlog. Đã thêm `QueryAdmissionLoadIntegrationTest`:
  - 20 request HTTP thật xuất phát cùng một vạch, giới hạn mặc định 8, AI bị giữ chậm;
  - đúng 8 request được nhận, 12 request bị từ chối ngay với `429 QUERY_BUSY` (retryable), không tạo history và không mở kết nối warehouse;
  - khi AI trả lời, cả 8 request SUCCESS, trả lại đủ 8 permit và đóng hết kết nối `wh_reader` (kiểm qua `pg_stat_activity`);
  - lặp 2 vòng.
- Checks: PASS `mvn test` 334/334; fmt check sạch.
- Còn thiếu: `feat/sprint7-be` và `feat/sprint8-be` chưa merge vào develop.

## 2026-12-03 09:55 UTC+07 · Sprint 8 · Backend · feat/sprint8-be

Commit `[T-8.3.2] docs: document docker compose run and record sprint 8 backend work` trên nhánh `feat/sprint8-be`.

- T-8.1.2: `GET /api/v1/evaluation/runs/compare?baseRunId=&targetRunId=` (ADMIN) so sánh hai run đã lưu cùng suite: delta/trend từng metric, đếm case IMPROVED/REGRESSED/UNCHANGED/ADDED/REMOVED, cờ `sameContext`. Không chạy lại SQL. Đã cập nhật contract `public-api.md`. Có unit test và integration test trên PostgreSQL.
- T-8.2.1: `SecurityFaultToleranceThreeEngineIntegrationTest` chạy trên PostgreSQL, MySQL và SQL Server thật:
  - 14 candidate độc hại cho mỗi engine (ghi/DDL/multi-statement/catalog hệ thống/sleep/đọc file/xp_cmdshell/SELECT INTO) đều bị chặn, dữ liệu warehouse không đổi;
  - AI lỗi 5xx/HTML/JSON hỏng → LLM_ERROR an toàn, không lộ chi tiết;
  - warehouse không kết nối được → lỗi an toàn;
  - statement timeout 1 s cắt câu nặng (TIMEOUT);
  - user chưa được cấp quyền nhận 403;
  - sau mỗi lỗi, câu hỏi tốt vẫn chạy được.
- T-8.3.2:
  - thêm `backend/Dockerfile` (non-root, healthcheck), `infra/docker/nginx.conf` và `HttpHealth.java` (Dockerfile frontend tham chiếu `nginx.conf` nhưng file này trước đó chưa có);
  - thêm `infra/compose.application.yml` và script `infra/local/compose.py` (init/up/status/logs/down) sinh env riêng cho từng container từ `.local`, không in secret;
  - backend có `NLA_WAREHOUSE_HOST_ROUTES` để container tới warehouse đăng ký `127.0.0.1` qua `host.docker.internal`, allowlist vẫn kiểm theo host đã đăng ký;
  - `GET /api/v1/health` mở không cần token đúng contract liveness;
  - đã ghi hướng dẫn chạy vào README mục 1b.
- Checks:
  - PASS `mvn test` 333/333 và fmt check;
  - PASS `pytest infra/local/test_compose.py` 4/4;
  - `docker compose up --wait`: 4 container healthy;
  - qua nginx :4173 với token Keycloak thật: test kết nối 3 warehouse reachable, hỏi AI (Ollama qwen2.5-coder:7b) SUCCESS trên PG/MySQL/SQL Server;
  - black/isort không chạy được do máy chưa cài; `pyproject` không đưa `infra/local` vào phạm vi black.
- Còn thiếu: nhánh `feat/sprint7-be` (test Sprint 7) chưa merge; nhánh này chưa mở PR.

## 2026-12-02 14:55 UTC+07 · Trực quan hóa · Frontend · module/analytics-report-and-charts

Commit `feat(frontend): ship 22 chart types and captured data evidence`.

- Màn Biểu đồ có chọn kiểu/gán cột Level 1–3 từ snapshot. Tooltip giữ giá trị gốc, đơn vị và số suy ra. Kiểm báo cáo tháng với nền sáng, tương phản tiêu đề 14,8:1, giữ đường lịch và 4 câu SQL. PASS build và 203 test FE trong suite; Chrome 22 kiểu, tooltip ở 3 họ renderer, phím Escape/lịch, viewport 390 px. 21 SQL Chinook + 1 đối chứng bất thường, ảnh và giới hạn AI được ghi tại docs/evidence/visualization. Nội dung VI/EN đã kiểm giao diện báo cáo và nhãn catalogue; chưa có thẩm định độc lập.

## 2026-12-02 14:55 UTC+07 · Trực quan hóa · AI · module/analytics-report-and-charts

Commit `feat(ai): validate extended chart hints without changing SQL grain`.

- Python nhận 22 kiểu đồ thị, kiểm metadata độc lập và hướng dẫn prompt về alias, histogram quan sát thô và thứ tự. PASS 148 test Python trong nhóm provider, kiểm ngữ nghĩa và biên bảo vệ. Ollama local qua Java: 22 câu, 13 snapshot, 10 SQL đúng khi rà và 5 đề xuất cùng tên biểu đồ. Structured output bật ở phiên QA; ca sai, từ chối, timeout có trong bảng minh chứng.

## 2026-12-02 14:55 UTC+07 · Trực quan hóa · Backend · module/analytics-report-and-charts

Commit `feat(backend): validate chart types against result columns`.

- Java kiểm kiểu và alias cột, đơn vị và phạm vi series, trả bảng nếu đề xuất không hợp lệ. Hỗ trợ nhóm dài và một dòng nhiều KPI. PASS 45 test Java ChartSpecsTest và QueryIntegrationTest trên stack Testcontainers. Luồng báo cáo tháng đang có dùng chung hạ tầng snapshot, phần truy vấn JDBC thuộc commit báo cáo.

## 2026-12-02 14:19 UTC+07 · Báo cáo tháng · Frontend · module/analytics-report-and-charts

Commit `feat(frontend): redesign analytics charts and monthly reports`.

- Nối form báo cáo và Chi tiết SQL với Java. Dùng bố cục sáng, dãy KPI và hai biểu đồ cạnh nhau trên desktop. Nhãn biểu đồ đọc từ semantic model đã chụp theo báo cáo. Thanh ngang có nhãn giá trị, đường lịch giữ điểm quan sát độc lập, bảng cho phép đối chiếu dữ liệu.
- PASS TypeScript/Vite, Prettier vùng thay đổi và 179 test Vitest. Chrome/Keycloak kiểm tiếng Việt ở 1440 px và tiếng Anh ở 390 px, 4 câu SQL, 5 thanh có nhãn, đủ 6 điểm ngày, đổi bảng/biểu đồ, mở lại snapshot, sửa định nghĩa và tải SVG ở kết quả gốc. Dữ liệu và định dạng vùng vi-VN được giữ khi đổi tiếng Anh. Chưa có đánh giá dịch thuật độc lập.
- Giải thích phạm vi và cơ chế trong [Báo cáo tháng và diễn giải kết quả](contracts/monthly-report.md). Hai commit trên nhánh công việc local của repo Hoàng.

## 2026-12-02 14:18 UTC+07 · Báo cáo tháng · Backend · module/analytics-report-and-charts

Commit `feat(backend): execute monthly reports from approved metrics`.

- Java biên dịch nhiều câu SELECT từ metric và chiều đã xác nhận. Các câu dùng chung kỳ nửa mở, giữ grain từng phép đo, kiểm tra đường nối, lưu SQL thực gửi JDBC và đọc lại snapshot theo quyền truy cập.
- PASS 29 bài `SemanticModelThreeEngineIntegrationTest` với PostgreSQL, MySQL và SQL Server. Kiểm biên đầu/cuối tháng, bảng điều chỉnh riêng, lưu/mở lại, quyền và đổi phiên bản. QA Chinook tháng 1/2025 trên ba hệ trả 37,62 USD, 7 hóa đơn, 5 nhóm quốc gia và 6 ngày có dữ liệu.
- Báo cáo dùng cột ngày/giờ địa phương đã chuẩn hóa, mỗi câu có snapshot riêng. Chinook chỉ trình bày các metric đã khai báo. Kiểm thử bảng điều chỉnh dùng fixture tích hợp riêng.

## 2026-12-02 13:17 UTC+07 · Sprint 1 · Frontend · module/hoang-sprint-01

Commit `fix(frontend): finish sprint 1 OIDC entry and logout`.

- Giữ App Shell và luồng truy vấn đã port từ repo gốc `toannnnq1424/text-to-sql`. Hoàn thiện T-1.2.3 theo backlog Hoàng: khách mới tự sang OIDC, trở về đúng màn, đăng xuất dừng ở trang chờ và phiên hết hạn được hướng dẫn đăng nhập lại.
- PASS 104 test frontend và build. Chrome đăng nhập OIDC, trở về đúng trang và đăng xuất với ADMIN, ANALYST, VIEWER. Không thay API hoặc dữ liệu.

## 2026-12-02 13:19 UTC+07 · Sprint 2 · Frontend · module/hoang-sprint-02

Commit `feat(frontend): connect sprint 2 warehouse registry and catalog`.

- Port UI Warehouses và Data Catalog từ `toannnnq1424/text-to-sql`, nối Java của Hoàng. Hiển thị khóa chính/ngoại qua metadata thật. Danh sách warehouse chấp nhận writer chưa cấu hình (`null`).
- Settings gọi API thử kết nối model đã lưu, giới hạn ADMIN. Giữ luồng SQL viewer, copy và cảnh báo cắt dòng hiện có.
- PASS build, format và 102 test frontend trước khi tích hợp Sprint 1. Browser QA đã kiểm tra kết nối PostgreSQL với ADMIN, tìm bảng và mở chi tiết Catalog với ADMIN/ANALYST. Chưa gọi probe model online.

## 2026-12-02 13:18 UTC+07 · Sprint 3 · Frontend · module/hoang-sprint-03-04

Commit `feat(frontend): bring sprint 3 semantic workbench to develop`.

- Port từ `toannnnq1424/text-to-sql` phần định nghĩa nghiệp vụ, validate/lưu model, chạy thử metric và duyệt gợi ý AI. Dùng contract Java của Hoàng cho phiên bản và endpoint.
- Build TypeScript và Vite đạt. Module dùng Wren Engine gián tiếp qua Java và Python hiện hữu. Không thêm fork hoặc runtime MCP Toolbox vào repo này.

- PASS 106 test frontend ở nhánh phát triển.
## 2026-12-02 13:20 UTC+07 · Sprint 4 · Frontend · module/hoang-sprint-03-04

Commit `feat(frontend): connect sprint 4 knowledge and analytics results`.

- T-4.1.3 đến T-4.3.1: port AI Knowledge, follow-up, sáu tab kết quả, chart controls từ repo gốc. Java nhận mã truy vấn trước thay vì yêu cầu FE tự ghép câu hỏi.
- Dữ liệu biểu đồ lấy từ snapshot Java. Hỗ trợ trục thời gian, tooltip giữ chính xác DECIMAL/BIGINT, xem trước bảng, xuất SVG và cỡ trang theo viewport.
- PASS 111 test, build và Prettier. Nhật ký lần trước đã kiểm browser ba độ rộng với Chinook. Đợt này cần xác nhận ghép nhánh và chạy lại smoke.

## 2026-12-02 13:22 UTC+07 · Sprint 5 · FE · module/hoang-sprint-05

Commit `feat(frontend): connect sprint 5 ingestion to upstream Java APIs`.

- T-5.1.3, T-5.2.3, T-5.3.3: dùng luồng nguồn, nạp file từ repo gốc và giữ contract/role của Hoàng. Java xác thực trước khi nạp; UI dùng nội dung upload, metadata và các trạng thái thật.
- PASS build và 118 test FE. Browser đã đi qua upload CSV, mapping, nạp 2 dòng và xuất hiện hành động mở dataset trên kho thử PostgreSQL. Kiểm chứng riêng các bước SQL và phân quyền sẽ ghi theo kết quả thực.

## 2026-12-02 13:22 UTC+07 · Sprint 6 · FE/BE integration · module/hoang-sprint-06

Commit `feat(frontend): connect sprint 6 pipelines, quality and query admission`.

- T-6.1.3, T-6.2.3, T-6.3.3: port pipeline bốn bước, lịch sử và sáu loại quy tắc từ repo gốc. Hủy chờ dùng AbortController. Backend có thể tiếp tục chạy nếu đã nhận yêu cầu đồng bộ.
- Nối riêng API kiểm tra namespace của processing writer và timestamp của từng bước. Dùng quy trình Java của PR #18 cho transaction, idempotency và kiểm tra dữ liệu.
- PASS 142 test/build FE và 8 test Java tích hợp admission, pipeline và quality trên tập kho PostgreSQL/MySQL/SQL Server. Chưa chạy lại mọi luồng UI bằng browser thật ở Sprint 6.

## 2026-12-02 13:24 UTC+07 · Sprint 7 · FE/BE integration · module/hoang-sprint-07-08

Commit `feat(frontend): connect sprint 7 evaluation, history and monitoring`.

- Kế thừa ba màn từ `toannnnq1424/text-to-sql`. Đánh giá có tiến độ, điểm theo engine, SQL thực tế và SQL tham chiếu. Lịch sử có dấu hiệu lệch phiên bản, tìm kiếm/lọc và tab audit ADMIN. Monitoring nối thống kê Java, service probes và sự kiện gần đây.
- Nối phần Java Hoàng còn thiếu bằng việc dùng lại bộ điều phối evaluation, Store và QueryService. Dùng corpus đã có sẵn trong nhánh Hoàng. Không thêm source fork hoặc bộ corpus khác. Wren Engine vẫn chỉ là dependency gián tiếp của pipeline AI hiện có.
- PASS build, 102 test FE và 32 test Java về truy vấn/phân quyền. Smoke của endpoint evaluation mới được kiểm riêng.

## 2026-12-02 13:29 UTC+07 · Sprint 8 · Frontend · module/hoang-sprint-07-08

Commit `feat(frontend): compare evaluation runs and harden result presentation`.

- T-8.1.3 lọc theo nhóm phân tích, từ chối và hỏi nối tiếp. So sánh hai run đã kết thúc từ cùng bộ câu hỏi và dataset, thông báo khi revision khác.
- T-8.2.3 kiểm độ chính xác số dạng chuỗi, NULL, dữ liệu lớn, copy giá trị dài và snapshot trống/không còn. T-8.3.1 bổ sung Việt/Anh cho màn so sánh, kết quả, thông báo lỗi và bộ lọc dùng chung.
- PASS 104 test frontend và build trong worktree Sprint 7–8. Chất lượng bản dịch chưa được người bản ngữ thẩm định, chưa khẳng định đã kiểm thủ công mọi trang tại mọi kích thước.

## 2026-12-02 13:34 UTC+07 · Sprint 8 · Java integration · module/hoang-sprint-08-release

Commit `fix(backend): resolve qualified metric columns through query aliases`.

- Nghiệm thu Sprint 8 phát hiện truy vấn metric Chinook qua Workbench lỗi PostgreSQL 42P01 khi công thức dùng cột có schema. Dùng lại patch đã viết trong đợt port trước, ràng buộc đúng table/alias ngay trên AST của JSqlParser. Giữ deny khi namespace hoặc bảng khác.
- PASS 37 test Java với PostgreSQL, MySQL và SQL Server. Đây là phần nối và chứng thực luồng FE từ Sprint 3, không mở thêm chức năng ngoài backlog.

## 2026-12-02 13:34 UTC+07 · Sprint 8 · FE kiểm chứng tích hợp · module/hoang-sprint-08-release

Commit `fix(frontend): localize selector controls and record release checks`.

- Địa phương hóa điều khiển selector dùng chung, tên trợ năng và phân trang với hai catalog hiện có.
- PASS Chrome OIDC và so sánh hai run PostgreSQL có dữ liệu thật, lọc nhóm từ chối, kiểm desktop 1440 px và mobile 390 px (không tràn ngang document). Hai run Chinook core ghi 48/48 ở chế độ deterministic.
- Sprint 5 PASS browser CSV 2 dòng → dataset mới, SQL Import có kiểm tra → 2 dòng, và VIEWER thấy đúng giao diện chỉ đọc ở 390 px. Sprint 6 kiểm thử API tích hợp bằng các kho thật ở ba engine. Phép đo chưa đại diện cho chất lượng Ollama, độ phủ toàn bộ viewport hay kiểm bản dịch bởi người bản ngữ.

## 2026-12-02 13:35 UTC+07 · Sprint 8 · FE · module/hoang-sprint-08-release

Commit `fix(frontend): preserve the localized selector search label`.

- Dùng khóa ngắn của selector để giữ tên trợ năng tiếng Việt mà kiểm thử điều hướng đang dùng. Tiếng Anh đọc cùng giá trị bản dịch.
- Kiểm thử trên server local đã xác nhận 24 nhóm metric trên từng engine. Màn compare tiếp tục đọc các run đã persist, UI ở 390 px không tràn ngang document.

## 2026-12-02 15:52 UTC+07 · AI và BE · module/analytics-report-and-charts

Commit `fix(ai): preserve query requirements and negotiate Ollama output`.

- Kiểm AST đối với các yêu cầu nhận dạng được về kỳ ngày, danh sách lọc, mức dữ liệu mỗi dòng và kiểu ngày đầu ra. Cho sửa ứng viên có giới hạn, giữ nguyên gate kiểm SQL của Java.
- Ollama local báo đúng HTTP 501 và không hỗ trợ structured output thì thử lại một lần với cùng prompt và phân tích JSON như cũ.
- PASS 530 test Python và 47 test Java liên quan đến truy vấn, biểu đồ, báo cáo. Chạy thật Ollama trên Chinook để ghi cả snapshot, từ chối và timeout. `qwen3.5:9b` vẫn hết ngân sách ở bảy ca và chưa được chọn làm mặc định.

## 2026-12-02 15:58 UTC+07 · FE và BE · module/analytics-report-and-charts

Commit `feat(visualization): render 22 analytical charts with native libraries`.

- Dùng Apache ECharts, Plotly Histogram và Waterfall, HTML cho KPI. Tách bước kiểm cột, phân phối, xếp hạng và cấu hình renderer. Thêm tooltip, chi tiết số liệu, xuất ảnh, phản hồi gán cột và giới hạn dữ liệu.
- Biểu đồ đường, cột và cột nhóm hỗ trợ 24 chuỗi và tối đa ba trục theo đơn vị. Dữ liệu dạng dài pivot không cộng lần hai. Giữ khoảng trống và các giá trị gốc, cho bật/tắt chuỗi qua chú giải.
- Báo cáo giữ kế hoạch nhiều SQL, hiển thị tiêu đề theo kỳ thực đã chọn và cho mở từng câu đã chạy.
- PASS build và 225 test frontend. PASS 47 test Java nhóm liên quan. Browser QA 70 ca, dữ liệu báo cáo live 37,62 USD và 7 hóa đơn, bốn SQL. Đã kiểm bố cục 1440 px và 390 px, catalog VI/EN và chuyển ngôn ngữ trên báo cáo. Chưa có thẩm định bản dịch độc lập.

## 2026-12-02 15:59 UTC+07 · QA và tài liệu · module/analytics-report-and-charts

Commit `test(visualization): record SQL, browser and Ollama evidence`.

- Lưu 22 ảnh từ SQL thật, 22 ảnh đối chứng độc lập và bốn ca nhiều chuỗi. Các bộ đầu vào lỗi có kết quả kiểm định trong `qa-run.json`. Cập nhật hướng dẫn chạy và kiểm toán từng renderer.
- PASS 70 ca Chrome với bộ renderer thật trong app, có 48 ca dương tính kiểm giao diện 390 px. PASS tải SVG biểu đồ, PNG KPI, chú giải thu gọn, tooltip và đối chiếu từng chuỗi theo đơn vị.
- Ghi riêng luồng live SQL Server, báo cáo nhiều SQL và Pareto với Ollama 4B. Ca OHLC dùng dữ liệu AAPL lịch sử từ nguồn Plotly có ref và SHA; ca 24 chuỗi cảm biến dùng fixture có đánh dấu.
- Kết quả Ollama local chưa đạt 22/22. Lần chạy 4B toàn bộ có 11 snapshot, 10 đúng khi rà SQL. 9B hết ngân sách ở cả bảy câu đã đo. Giữ kết quả lỗi trong hồ sơ.

## 2026-12-02 16:06 UTC+07 · FE · module/analytics-report-and-charts

Commit `fix(visualization): keep trends readable on hover and narrow screens`.

- Sửa trạng thái hover làm mờ các chuỗi khác. Tăng độ dày nét với nhiều chuỗi và dùng vạch trục số cách đều.
- Dưới 500 px, mặc định vẽ một trục đơn vị, cho chuyển đơn vị hoặc mở đủ trục. Danh sách chuỗi mobile có tên đầy đủ và lưu lựa chọn khi đổi đơn vị.
- Chú thích đường ngắt tại mốc thiếu. Ca đối chứng giữ tháng 3 là NULL. Chrome đối chiếu độ đậm của 24 chuỗi, đổi cả ba đơn vị, bật/tắt chuỗi và kiểm vùng vẽ đạt khoảng 80% chiều rộng tại 390 px.
- Build, 226 test frontend và 70 ca Chrome PASS. Đã cập nhật các ảnh liên quan.

## 2026-12-02 19:23 UTC+07 · FE và QA · module/analytics-report-and-charts

Commit `feat(visualization): deepen chart analysis and calendar navigation`.

- Rà 22 biểu đồ với gallery và phương pháp thống kê chính thức. Cải thiện trục, số liệu thiếu và mẫu số. Phân tán/bong bóng giữ tọa độ và đọc được dòng nguồn, tùy chọn hồi quy theo nhóm. Histogram kiểm khoảng và số mẫu. Ma trận nhiệt có thang màu chung và phân trang theo cột.
- Lịch nhiệt có tuần, tháng và năm với cùng giá trị theo ngày. Biểu đồ năm căn tháng 1–12 giữa các năm và cuộn bên trong vùng vẽ trên màn hẹp. Box Plot hỗ trợ nhóm con và lớp mẫu gốc theo quy tắc Tukey. Các biểu đồ Level 3 cải thiện ngưỡng Pareto, chuyển đổi phễu, hạng hòa, nến và diễn giải ngưỡng bất thường.
- PASS frontend build, Prettier, 239 Vitest và 73 ca Chrome. Đối chiếu lịch trực tiếp trên PostgreSQL, MySQL, SQL Server qua Java và OIDC, mỗi engine trả 10 ngày và tổng 65,34 USD. Kiểm lại báo cáo tháng 1 với bốn SQL và cùng kết quả 37,62 USD, 7 hóa đơn trên ba engine. Seattle bổ sung 366 ngày, 84 ô ma trận và 368 quan sát cho Box Plot hai cấp.
- Đã kiểm bố cục tiếng Việt và tiếng Anh ở 390 px, điều hướng lịch bằng bàn phím và ảnh bằng chứng từ renderer thật. Chưa có thẩm định bản dịch độc lập. Giữ nguyên hồ sơ đo Ollama của đợt trước.

## 2026-12-02 20:26 UTC+07 · AI và QA · module/analytics-report-and-charts

Commit `fix(ai): ground complex chart requests in result shape`.

- Python bổ sung hợp đồng cho kiểu biểu đồ được nêu rõ trong câu hỏi, giữ alias, mức nhóm, dữ liệu quan sát và thứ tự chuỗi. Giữ nguyên cổng kiểm SQL và hợp đồng Java.
- PASS 530 test Python. Sáu câu Ollama 4B được đối chiếu với SQL độc lập và toàn bộ trang snapshot. Trước sửa có 2/6 ca khớp alias và giá trị. Sau sửa có 3/6 và ba ca hết giờ. Thử nghiệm prompt rút gọn đạt 0/6 và đã bỏ. Chưa xác nhận tăng tốc model.
- Chrome mở ba ca đạt từ lịch sử thật và so số điểm, giá trị gốc hoặc thống kê được vẽ. Minh chứng lưu dưới `docs/evidence/visualization/ollama-complex/`.

## 2026-12-02 20:27 UTC+07 · FE và QA · module/analytics-report-and-charts

Commit `feat(visualization): improve chart fidelity and verify all tooltips`.

- Cải thiện bố cục toàn bộ 22 dạng, thông báo phạm vi snapshot và mở bảng nguồn theo nhu cầu. Gợi ý biểu đồ kiểm vai trò semantic, grain và cột thực trả về. Treemap kiểm tính đầy đủ, combo có zoom và tooltip timestamp theo trục. Waterfall, Box, OHLC và Anomaly phân biệt rõ dữ liệu, ngưỡng hoặc đơn vị trong tooltip.
- Phân tán/bong bóng phóng vùng tập trung bằng thống kê tứ phân vị hoặc kéo từng trục riêng. Trên 25 điểm Ollama đã đối chiếu, chế độ phóng giữ 20 điểm. Phóng thủ công vào dải Y khoảng 5–10 triệu và đổi điểm xem không làm mất zoom.
- Snapshot tải tối đa hai trang song song, kiểm schema/truncate/thứ tự và giữ giới hạn byte. Resize gộp theo frame, giữ tải renderer theo nhu cầu. Dọn khoảng 267 MiB từ dependency trùng của worktree frontend Sprint 6 và 227 ảnh QA trùng SHA-256. Giữ mã nguồn, dữ liệu và bằng chứng gốc.
- PASS build, Prettier, 250 Vitest và 73 ca Chrome. Trong đó 22/22 biểu đồ có số liệu trên tooltip thật khi rê chuột, KPI cũng dùng được bằng bàn phím. Kiểm bố cục VI/EN ở 390 px. Chất lượng bản dịch chưa được thẩm định độc lập. Backend Sprint 8 giữ nguyên.

## 2026-12-02 20:28 UTC+07 · FE báo cáo · module/analytics-report-and-charts

Commit `feat(report): surface planned and executed SQL by section`.

- Form báo số câu SQL dự kiến theo từng phần. Tab Chi tiết SQL có mục lục và số câu, snapshot báo cáo ghi số hoàn tất/tổng số và phân biệt trạng thái một phần. KPI có tooltip theo chuẩn biểu đồ và đọc công thức nếu semantic model khai báo.
- PASS Chrome trên SQL Server Chinook đăng nhập OIDC thật, từ nhận diện câu tiếng Việt đến chạy 4 SQL, 37,62 USD và 7 hóa đơn, xem SQL, mở lại snapshot và bố cục tiếng Anh 390 px. Đối chiếu cùng số liệu trên PostgreSQL và MySQL qua API. Frontend build và 250 Vitest PASS.
- Luồng tách báo cáo tháng dùng kế hoạch semantic của Java hiện có, mỗi câu có giao dịch đọc riêng. Mã backend giữ nguyên.

## 2026-12-02 20:41 UTC+07 · FE và QA · module/analytics-report-and-charts

Commit `feat(visualization): refine light tooltips and simplify KPIs`.

- Thiết kế tooltip nền sáng theo mốc và giá trị. Tooltip chuỗi căn số và đơn vị sang phải, có dấu màu, giữ dữ liệu chính xác và cho cuộn trên màn hẹp. HTML xử lý nhãn và số từ warehouse dưới dạng văn bản. KPI dùng một dải trung tính với nút sao chép cạnh giá trị, áp dụng cả trên báo cáo tháng.
- Kiểm gợi ý KPI theo semantic metadata, loại cột không vẽ được khỏi đề xuất và kiểm preview cùng ngân sách snapshot. Hủy cặp tải khi có trang lỗi và tái dùng bộ định dạng số. Phép đo riêng cho 30.000 lượt định dạng từ 893 ms xuống 17 ms trên máy thử. Chưa đo ảnh hưởng đến thời gian hết một truy vấn.
- PASS build, Prettier, 258 Vitest và 73 Chrome với tooltip thật ở 22/22 kiểu. Kiểm 24 mục cuộn trong plot ở 390 px. Chrome kiểm lại báo cáo OIDC và bốn SQL trên Chinook SQL Server, VI/EN và 390 px. Chưa thẩm định nội dung bản dịch độc lập. Backend Sprint 8 giữ nguyên.
- Dọn 57.924 KiB trong thư mục QA, gồm 284 ảnh trùng SHA-256 đã có bản trong repo và môi trường cài Black/isort không có tiến trình sử dụng. Giữ bằng chứng gốc và các dịch vụ đang chạy.

## 2026-12-02 20:53 UTC+07 · Data và QA · module/analytics-report-and-charts

Commit `fix(data): infer exact numeric file types efficiently`.

- Giới hạn ở parser nạp file Sprint 5 (T-5.3.1). Nhận diện ký pháp khoa học và số ngoài BIGINT khi biểu diễn chính xác bằng DECIMAL(38,10). Giữ nguyên số có số 0 ở đầu, kiểu không biểu diễn chính xác và giá trị vượt miền dưới dạng chuỗi. Dừng suy luận kiểu khi đã chốt STRING. Tất cả ô vẫn được đọc, xác thực và ghi nguyên giá trị vào spool.
- PASS 63 test file-service/data và 2 test đánh giá cần môi trường AI. FastAPI xác thực và đọc đủ 13 định dạng. 10 ca CSV đã đối chiếu từ kiểu suy luận đến bộ chuyển đổi giá trị Java 21. Mã tích hợp thư viện và định dạng trao đổi giữ nguyên.
- Trên hai CSV 60.000 dòng × 20 cột, trung vị 5 lượt đo parse, suy luận và ghi spool lần lượt giảm từ 1,791 s xuống 0,800 s với cột hỗn hợp và từ 1,208 s xuống 0,917 s với cột số. So với baseline `2a4e48d`, metadata và SHA-256 spool bằng nhau. Chưa đo thời gian ghi vào warehouse.

## 2026-12-02 20:55 UTC+07 · Backend và QA · module/analytics-report-and-charts

Commit `fix(backend): batch warehouse column discovery by schema`.

- Tối ưu hạng mục quét metadata Sprint 2 (T-2.1.1). JDBC quét cột một lần cho mỗi schema có bảng, ghép lại theo đúng catalog/schema và tên bảng, giữ thứ tự cột gốc. Từ điển dữ liệu bỏ lần liệt kê schema bị lặp. Giữ API, mô hình, giới hạn và quyền truy cập hiện hành.
- Trên PostgreSQL, MySQL và SQL Server, fixture có ba bảng/view trong schema cần đọc và schema/bảng gần tên chứa dấu gạch dưới. Quét theo lô trả đúng tên bảng, đúng thứ tự cột và khóa chính, với một lần gọi JDBC lấy cột so với ba lần của đường gọi cũ. Phép đo đếm lời gọi metadata, chưa đo độ trễ API toàn tuyến.
- PASS 29 test Java 21 gồm discovery, query, registry, data quality và file ingestion trên ba engine. Test Java file ingestion dùng parser giả lập. Giữ nguyên các file Backend Sprint 8.

## 2026-12-02 20:57 UTC+07 · AI và QA · module/analytics-report-and-charts

Commit `fix(ai): resolve warehouse table mentions accurately and efficiently`.

- Tối ưu bộ chọn ngữ cảnh Sprint 2 (T-2.1.2). Sửa nhận diện tên bảng có dấu chấm hoặc dấu nháy trong tên đã trích dẫn. Khớp cụm từ theo từ, dùng chỉ mục tên bảng, độ dài và ký tự lặp khi so khớp gần. Giữ quy tắc từ chối tên mơ hồ. Luồng này thuộc ứng dụng, không sửa Wren Engine hoặc MCP Toolbox for Databases.
- PASS 544 test AI và profile, kiểm chứng Sprint 2 về rút 32 bảng còn 2 và giữ đường JOIN. Trên danh mục synthetic 1.001 bảng, tám câu, trung vị 7 lượt xen kẽ, thời gian CPU bộ chọn từ 161,2 xuống 20,0 ms/câu với khớp gần và từ 56,7 xuống 8,4 ms khi chỉ khớp chính xác. Kết quả chọn bảng của các câu đo bằng baseline. Chưa đo độ trễ tổng của mô hình.
- Ollama local qwen3:4b sinh SELECT COUNT với tên album chính xác, đối chiếu SQL thực trên PostgreSQL Chinook được 347. Bản cũ và bản mới cùng phân giải albummm về public.album, nhưng model từ chối với INSUFFICIENT_CONTEXT ở cả hai. Không kiểm thử provider online.

## 2026-12-02 20:58 UTC+07 · Frontend và QA · module/analytics-report-and-charts

Commit `refactor(frontend): simplify the visualization workbench layout`.

- Tinh chỉnh hạng mục kết quả và biểu đồ đã triển khai từ Sprint 4 (T-4.3.1). Tiêu đề và nhóm thao tác rõ, khung vẽ chiếm hết chiều rộng cột, bớt nền và khung bọc. Thiết lập cột chỉ mở khi cần. Mục xem dữ liệu nguồn hiển thị số dòng và cho mở bảng ngay dưới hình.
- PASS build, Prettier, 258 Vitest và 73 ca Chrome. Đọc tooltip trên 22/22 loại. Với truy vấn SQL Server qua OIDC, kiểm bàn phím, tiêu điểm, bảng nguồn và xuất SVG trên desktop tiếng Việt 1.440 px và màn tiếng Anh 390 px. Kiểm hiển thị và tương tác song ngữ, chưa có thẩm định bản ngữ độc lập.
- Lưu 4 ảnh sau kiểm thử tại `docs/evidence/visualization/workbench-layout/`. Biểu đồ dùng renderer, logic ngữ nghĩa và dữ liệu truy vấn đang có.

## 2026-12-02 21:26 UTC+07 · AI và semantic · module/analytics-report-and-charts

Commit `fix(semantic): validate conditional KPIs and index metadata accurately`.

- Sprint 2–3. Chỉ lập chỉ mục từ tên, mô tả, đồng nghĩa và grain thật. Tránh lấy từ trang trí của metadata làm tín hiệu kéo bảng khác vào ngữ cảnh. Giữ cấu hình chọn ví dụ theo contract hiện tại.
- Business compiler hỗ trợ CASE có kiểu và cột đã kiểm định, lưu AST công thức để tái dùng, tìm đường nối theo tầng với số đường đồng hạng có giới hạn. Hai đường cùng độ dài vẫn trả lỗi mơ hồ. Compiler tham gia kiểm bản nháp semantic-assist. API biên dịch riêng đã được kiểm qua Wren Engine; chưa nối làm caller mới trong Java. Giữ nguyên các đoạn truy vấn metadata kế thừa MCP Toolbox for Databases.
- PASS 112 test semantic trọng tâm. KPI tổng có điều kiện qua Wren Engine 0.4.0 và tài khoản chỉ đọc khớp đối chứng độc lập trên 24 quốc gia ở PostgreSQL, MySQL và SQL Server. Tìm đường mơ hồ 16 tầng giảm 104,8 xuống 0,4 ms. Lập kế hoạch 100 metric × 35 chiều giảm 51,6 xuống 25,1 ms với SQL bằng nhau. Lập chỉ mục nguội 1.000 bảng giảm 351,5 xuống 213,6 ms. Đây là phép đo CPU thành phần.

## 2026-12-02 21:26 UTC+07 · FE biểu đồ · module/analytics-report-and-charts

Commit `fix(visualization): preserve explicit field roles for complex charts`.

- Sprint 4. Giữ vai trò cột được nêu rõ, kiểm alias theo tên trả về, tách cột thứ tự phễu khỏi số khách và nhận năm dạng DECIMAL nguyên trong bump. Khôi phục nhóm từ snapshot đủ khi chỉ có một cách ánh xạ hợp lệ. Hiển thị yêu cầu chỉnh cột khi alias mơ hồ hoặc thiếu.
- PASS 282 test frontend, build và Prettier. 73 Chrome PASS, gồm 22 snapshot SQL render có tooltip, 22 fixture, 22 ca từ chối và bảy ca nhiều chuỗi. Ba snapshot Ollama đã lưu mở tự động và khớp SQL. Bộ nghiệm thu sinh SQL trực tiếp được chạy riêng.

## 2026-12-02 21:27 UTC+07 · FE báo cáo · module/analytics-report-and-charts

Commit `feat(report): compare closed months using governed KPI snapshots`.

- Điều tra biến động trong báo cáo tháng hiện có. Giữ nguyên KPI, phiên bản, chiều thời gian và múi giờ. Dùng endpoint báo cáo hiện có chạy riêng kỳ trước, kiểm hai kỳ đã kết thúc và dùng phép trừ thập phân chính xác. Chỉ xếp hạng nhóm khi công thức có tính cộng được đã xác định và các nhóm cộng khớp tổng ở cả hai kỳ. Lưu liên kết so sánh và mở SQL của từng kỳ.
- PASS 24 test liên quan, typecheck và Chrome OIDC với SQL Server Chinook. Tháng 2 so tháng 1/2025 giảm 9,90 USD. Canada giảm 11,88 USD và đã đối chiếu bằng SQL độc lập. Chrome kiểm VI desktop, EN 390 px, bàn phím và tải lại snapshot. Chưa thẩm định bản ngữ. Lưu hai ảnh trong docs/evidence/visualization.

## 2026-12-02 21:53 UTC+07 · AI và QA biểu đồ · module/analytics-report-and-charts

Commit `fix(ai): validate and complete complex chart query projections`.

- Nâng các hạng mục sinh SQL và ChartSpec đã triển khai từ Sprint 2–4. Ollama dùng phản hồi có cấu trúc gọn cho Combo, phễu và Bump khi yêu cầu đủ rõ. Kiểm alias của SELECT ngoài và tham chiếu qua CTE. Khôi phục cột đã tồn tại qua bước cửa sổ, kiểm các ngưỡng phễu và chuẩn hóa đầu ra năm khi điều kiện đã rõ. Sửa cú pháp tối đa một lần và kiểm lại toàn bộ. Java giữ quyền quyết định thực thi và giữ các giới hạn hiện hành.
- PASS 569 test AI/profile, 282 test frontend, build và 73 ca Chrome gallery với 22/22 tooltip từ SQL. Trong lượt cuối, sáu câu Ollama qwen3:4b đều khớp SQL độc lập tới toàn bộ snapshot và đều tự mở đúng biểu đồ trên Chrome. Trung vị API của lượt đầu và cuối lần lượt 31,93 và 8,72 giây với ngân sách 35 giây. Lưu các lượt chưa đạt và ảnh của lượt đạt.
- Phép kiểm câu hỏi tự do chạy PostgreSQL Chinook và chỉ dùng Ollama local. Ca bong bóng do frontend ánh xạ từ yêu cầu và các cột thật. Phễu vẫn yêu cầu xác nhận cùng cohort. Kiểm KPI semantic riêng đã chạy trên ba engine. Không thay đổi file Java trong đợt này. Xem docs/evidence/visualization/ollama-semantic.md.
