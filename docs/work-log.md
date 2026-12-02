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
