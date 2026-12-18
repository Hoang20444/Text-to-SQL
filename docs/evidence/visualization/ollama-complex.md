# Truy vấn phức tạp và biểu đồ từ Ollama local

Cùng sáu câu hỏi, cùng PostgreSQL Chinook, cùng `qwen3:4b`, mode API, chạy tuần tự qua Java và Python. Ngân sách suy luận 35 giây. Mỗi ca có một câu SQL đối chứng viết độc lập và chạy chỉ đọc. Với truy vấn thành công, bộ kiểm đọc tất cả trang snapshot và kiểm trạng thái bị cắt, alias, số dòng và giá trị. Giá trị số dùng sai số làm tròn 0,001 đối với các phép đo. Thời gian dưới đây là một lượt mỗi cấu hình, gồm cả xử lý Java.

| Câu hỏi | Số dòng đối chứng | Trước sửa | Sau sửa | Đồ thị đã đối chiếu |
| --- | ---: | --- | --- | --- |
| Pareto doanh số theo thể loại, nối ba bảng | 24 | Trả 24 dòng, lệch alias, 13,8 s | Đủ và khớp, 28,9 s | [Cột đóng góp và đường lũy kế](ollama-complex/pareto.png) |
| Combo tổng tháng và tổng lũy kế với window | 12 | Lỗi AI, 21,6 s | Hết hạn, 35,4 s | Cần snapshot đạt |
| Cột chồng theo năm và quốc gia, nối hóa đơn và khách hàng | 15 | Dữ liệu khớp, gợi ý thanh ngang, 11,8 s | Dữ liệu khớp, Java báo chart dạng bảng, 25,2 s | [5 năm × 3 quốc gia](ollama-complex/stacked-bar.png) |
| Bong bóng theo thể loại, hai AVG và một COUNT | 25 | Dữ liệu khớp, gợi ý phân tán, 13,1 s | Dữ liệu khớp, Java báo chart dạng bảng, 31,7 s | [Toàn miền](ollama-complex/bubble.png) · [Vùng tập trung](ollama-complex/bubble-focus.png) · [Chỉnh trục Y về 5–10 triệu](ollama-complex/bubble-y-window.png) |
| Phễu bốn bước mua lại, COUNT theo khách và ngưỡng | 4 | AI từ chối, 3,0 s | Hết hạn, 35,7 s | Cần snapshot đạt |
| Bump so hạng ba quốc gia qua năm | 15 | AI từ chối, 2,1 s | Hết hạn, 36,3 s | Cần snapshot đạt |

Tỷ lệ khớp đủ alias và số liệu tăng từ **2/6 lên 3/6** trong phép thử này. Ba snapshot đạt đã mở lại từ lịch sử qua đăng nhập thật. Browser kiểm tra kiểu đầu ra, số quan sát và giá trị renderer so với SQL đối chứng. Ở cột chồng, FE tự ánh xạ kỳ, nhóm và metric vì chỉ có một bộ cột phù hợp. Ở bong bóng, FE đọc ba vai trò được nêu rõ trong câu hỏi rồi kiểm alias thực sự có trong snapshot. Cả hai luồng này dùng bảng kết quả đã thực thi và không gọi thêm model hoặc thay đổi SQL. Các ca bị hết giờ và thời gian từng ca vẫn được lưu. Lần này chưa chứng minh Ollama nhanh hơn. Một thử nghiệm rút ngắn toàn bộ prompt local đạt 0/6 và đã được bỏ khỏi cấu hình chạy.

## Chạy lại

Thiết lập tài khoản QA và provider Ollama `qwen3:4b`, bật PostgreSQL Chinook, Java, OIDC và frontend Vite. Đặt `CHART_QA_PASSWORD` trong môi trường. Nếu dùng container khác thì đặt `CHART_QA_POSTGRES`. Bộ chụp ảnh dùng Chrome và Playwright qua `CHART_QA_PLAYWRIGHT` nếu package được cài bên ngoài repo.

```sh
node docs/evidence/visualization/complex-ollama.cjs .local/qa-levels/complex.json
node docs/evidence/visualization/capture-complex.cjs \
  .local/qa-levels/complex.json .local/qa-levels/complex-captures
```

[Nhật ký đối chứng và lệch alias](ollama-complex/runs.json) · [Nhật ký kiểm trực quan](ollama-complex/browser.json) · [Ràng buộc AI theo loại biểu đồ](../../../ai-service/chart_intent.py) · [Quy trình phân rã riêng cho báo cáo tháng](../../contracts/monthly-report.md).
