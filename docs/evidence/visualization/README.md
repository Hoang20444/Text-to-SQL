# Minh chứng đồ thị Level 1–3

Mỗi ảnh được chụp bằng Chrome từ màn **Kết quả truy vấn → Biểu đồ → Chọn kiểu biểu đồ**. Các ca 01–20 và 22 lấy kết quả bằng SQL chỉ đọc trên PostgreSQL Chinook. Ca 21 dùng một chuỗi đối chứng chạy trong PostgreSQL với ngày đột biến đã biết. Kiểm thử trình duyệt cấp các snapshot đó vào API test để kiểm tra cấu trúc và giao diện tái lập được. Ảnh Pareto trực tiếp và ảnh báo cáo tháng bên dưới đi qua Java, xác thực OIDC và kho dữ liệu đang chạy.

[22 câu SQL đối chiếu và câu hỏi](chinook-qa.sql) · [Điều kiện và cách dùng](../../contracts/visualization-levels.md) · [Thiết kế báo cáo nhiều SQL](../../contracts/monthly-report.md)

| Level | Kiểu biểu đồ | Câu hỏi thực tế hoặc kiểm thử |
| --- | --- | --- |
| 1 | [01 column](01-column.png) | Tổng giá trị hóa đơn theo 5 quốc gia thanh toán được chọn là bao nhiêu? |
| 1 | [02 line](02-line.png) | Doanh số mỗi tháng từ năm 2024 thay đổi như thế nào? |
| 1 | [03 pie](03-pie.png) | Tỷ trọng tổng hóa đơn của mỗi quốc gia trong 5 quốc gia được chọn? |
| 1 | [04 donut](04-donut.png) | Tỷ trọng đó hiển thị dạng vành khuyên như thế nào? |
| 1 | [05 area](05-area.png) | Diễn biến doanh số tháng từ năm 2024 nếu đọc theo diện tích? |
| 1 | [06 number](06-number.png) | Tổng tiền và số hóa đơn của toàn bộ Chinook? |
| 2 | [07 grouped-bar](07-grouped-bar.png) | So sánh doanh số Canada, Pháp và Mỹ theo năm. |
| 2 | [08 stacked-bar](08-stacked-bar.png) | Ba quốc gia trên đóng góp bao nhiêu vào tổng được quan sát mỗi năm? |
| 2 | [09 scatter](09-scatter.png) | Thời lượng và kích thước file trung bình theo thể loại tương quan ra sao? |
| 2 | [10 histogram](10-histogram.png) | Giá trị một hóa đơn phân bố trong những khoảng nào? |
| 2 | [11 heatmap](11-heatmap.png) | Tháng nào và thứ mấy trong tuần ghi nhận giá trị hóa đơn cao? |
| 2 | [12 bubble](12-bubble.png) | Mối liên hệ giữa thời lượng, dung lượng trung bình và số bài theo thể loại? |
| 2 | [13 combo](13-combo.png) | Doanh số và số hóa đơn thay đổi thế nào trên cùng trục tháng? |
| 2 | [14 treemap](14-treemap.png) | Số track theo nhóm thể loại và loại media phân bổ như thế nào? |
| 3 | [15 waterfall](15-waterfall.png) | Các tháng làm tăng hoặc giảm doanh số bao nhiêu so với tháng liền trước? |
| 3 | [16 pareto](16-pareto.png) | Những quốc gia nào đóng góp khoảng 80% tổng doanh số trong nhóm đã chọn? |
| 3 | [17 box](17-box.png) | Phân phối, trung vị và điểm xa của giá trị hóa đơn theo quốc gia? |
| 3 | [18 funnel](18-funnel.png) | Còn bao nhiêu khách đạt ngưỡng 1, 3, 5 và 8 lần mua? |
| 3 | [19 bump](19-bump.png) | Thứ hạng doanh thu ba quốc gia thay đổi thế nào qua các năm? |
| 3 | [20 candlestick](20-candlestick.png) | Giá trị hóa đơn đầu, cuối, lớn nhất và nhỏ nhất theo tháng năm 2025? |
| 3 | [21 anomaly](21-anomaly.png) | Ngày nào trong chuỗi kiểm thử có mức cao khác thường theo median/MAD? |
| 3 | [22 calendar](22-calendar.png) | Những ngày có giao dịch trong năm 2025 tập trung ở thời điểm nào? |

## Luồng thật và giao diện

- [Pareto qua Java trên SQL Server Chinook](pareto-live-sql-server.png). Mở truy vấn tổng doanh số theo nước, chọn Pareto và kiểm tra đúng 5 thanh.
- [Báo cáo tháng và biểu đồ phân rã](monthly-report.png) · [Chi tiết từng câu SQL](monthly-report-sql.png). Báo cáo Chinook tháng 1/2025 chạy bốn câu, trả 37,62 USD và 7 hóa đơn. Số liệu khớp giữa PostgreSQL, MySQL và SQL Server. Bài test có bảng hoàn trả riêng để kiểm tra fan-out.
- [Lịch nhiệt ở viewport 390 px](calendar-mobile.png). Màn không tràn ngang. Bộ kiểm tra đối chiếu số ngày, cường độ màu theo giá trị và ngày trống.


## Tooltip và thử qua AI

- [Tooltip Pareto trên kết quả thật](hover-pareto.png) hiện giá trị và phần trăm lũy kế.
- [Tooltip bong bóng](hover-bubble.png) hiện hai tọa độ và giá trị mã hóa bằng diện tích.
- [22 câu hỏi chạy Ollama local](ollama-results.md) ghi đúng cả ca lỗi, timeout và ca sai grain. [Pareto qua Ollama → Java → PostgreSQL → giao diện](pareto-ollama-e2e.png) là một ca đã đối chiếu.
