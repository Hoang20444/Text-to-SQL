# Nhật ký triển khai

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
