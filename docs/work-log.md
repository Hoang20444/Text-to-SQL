# Nhật ký triển khai

## 2026-12-02 13:17 UTC+07 · Sprint 1 · Frontend · module/hoang-sprint-01

Commit `fix(frontend): finish sprint 1 OIDC entry and logout`.

- Giữ App Shell và luồng truy vấn đã port từ repo gốc `toannnnq1424/text-to-sql`. Hoàn thiện T-1.2.3 theo backlog Hoàng: khách mới tự sang OIDC, trở về đúng màn, đăng xuất dừng ở trang chờ và phiên hết hạn được hướng dẫn đăng nhập lại.
- PASS 104 test frontend và build. Chrome đăng nhập OIDC, trở về đúng trang và đăng xuất với ADMIN, ANALYST, VIEWER. Không thay API hoặc dữ liệu.
