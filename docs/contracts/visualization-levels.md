# Biểu đồ phân tích từ kết quả truy vấn

1. Mở **Kết quả truy vấn → Biểu đồ** để xem biểu đồ gợi ý hoặc bảng kết quả.
2. Mở **Chọn kiểu biểu đồ** và chọn một trong 22 kiểu thuộc ba level. Câu hỏi nêu rõ loại biểu đồ sẽ mở thẳng cấu hình tương ứng. Mục **Thiết lập cột** cho phép sửa các cột đã chọn. Nếu thiếu cột bắt buộc, form mở sẵn và cho biết điều kiện để vẽ.
3. Rê chuột lên điểm, thanh, lát, râu hộp, nến hoặc ô nhiệt để đọc số liệu. Mở **Xem dữ liệu truy vấn** để đối chiếu các dòng nguồn. Nhóm biểu đồ trung cấp còn có nút duyệt từng điểm từ bàn phím. Nhóm nâng cao có bảng **Xem số liệu của biểu đồ** cho các thống kê đã biến đổi. Dùng **Tải biểu đồ SVG** để lưu hình và mở tab **Dữ liệu** để xuất CSV.

Đổi kiểu, cột hoặc thứ tự hiển thị dùng cùng snapshot đã thực thi và giữ dữ liệu warehouse nguyên trạng. Truy vấn trả bảng là lựa chọn phù hợp nếu câu hỏi yêu cầu xem chi tiết từng dòng. Nếu bạn chọn một biểu đồ chuyên biệt mà dữ liệu thiếu ngữ nghĩa, trạng thái lỗi giữ nguyên kiểu đã chọn để bạn điều chỉnh cột hoặc đặt lại câu hỏi.

## Level 1

| Biểu đồ | Cấu trúc dữ liệu và cách đọc |
| --- | --- |
| Cột | Mỗi hạng mục một dòng, chọn một hoặc nhiều cột số. Trục giá trị có mốc 0, chấp nhận số âm. Có thể giữ thứ tự SQL hoặc xếp hạng theo chỉ số chính. |
| Đường | Mỗi mốc thời gian một dòng và một hoặc nhiều chỉ số, hoặc dữ liệu dài mỗi kỳ–nhóm một dòng. Giá trị NULL ngắt đoạn. Xem quy tắc khoảng trống thời gian bên dưới. |
| Hình tròn | Tối đa sáu nhóm loại trừ nhau, mỗi nhóm một giá trị không âm, tổng dương. SQL cần trả đủ các nhóm của mẫu số cần mô tả. |
| Vành khuyên | Cùng điều kiện tỷ trọng. Tổng của các nhóm xuất hiện ở tâm. |
| Diện tích | Cột thời gian và chỉ số cùng đơn vị. Nếu có nhiều phần cộng được, có thể chọn **Chồng theo tổng**. Phần âm và dương chồng riêng theo mốc 0. |
| KPI | Đúng một dòng tổng hợp. Mỗi chỉ số được ánh xạ vào một ô, hiển thị theo đơn vị riêng. Giá trị NULL được trình bày là thiếu dữ liệu. |

Nếu SQL chủ động lọc còn Top-K quốc gia rồi tính tỷ trọng, phần trăm trả lời cho Top-K đó. Muốn đọc tỷ trọng toàn bộ thì phải trả đủ nhóm phù hợp, ví dụ nhóm nhỏ được cộng thành **Khác** ngay trong SQL.

**Khoảng trống thời gian.** Báo cáo theo ngày khai báo kỳ ngày, nên đoạn đường đứt tại các ngày thiếu. Với truy vấn thông thường, biểu đồ suy ra kỳ tháng hoặc năm khi có ít nhất ba mốc đều rơi vào đầu tháng lúc 00:00 UTC và có một cặp kỳ liền nhau. Nếu tất cả mốc là ngày 1/1, nhận dạng kỳ năm. Với các mốc không theo quy luật đó, biểu đồ giữ khoảng cách thời gian theo dữ liệu trả về. Muốn thể hiện ngày hoặc kỳ trống theo lịch nghiệp vụ riêng, trả dòng NULL cho những kỳ cần hiển thị. Khi có khoảng trống, biểu đồ ghi chú ngay dưới vùng vẽ. Số 0 là quan sát hợp lệ.

## Level 2

| Biểu đồ | Cấu trúc dữ liệu và cách đọc |
| --- | --- |
| Cột theo nhóm | Hạng mục và nhiều chuỗi giá trị. Dạng dài dùng hạng mục, nhóm và một chỉ số, mỗi cặp hạng mục–nhóm tối đa một dòng. |
| Cột chồng | Cùng cấu trúc với cột nhóm. Dùng các thành phần cộng được và cùng đơn vị, giữ số âm và dương ở hai phía của mốc 0. Nếu một phần chưa có giá trị, toàn chồng tại hạng mục đó để trống và có ghi chú. |
| Phân tán | Hai số đo trực tiếp trên cùng quan sát. Có thể gán nhóm màu và nhãn điểm. Hai đường tham chiếu trung vị và đường hồi quy là tùy chọn. Điểm trùng giữ nguyên vị trí và báo số lượt. Trục log chỉ áp dụng cho cột có mọi giá trị dương. |
| Histogram | Một cột số, mỗi dòng là một quan sát. Các khoảng có bề rộng bằng nhau, đóng ở đầu và mở ở cuối. Khoảng cuối bao gồm giá trị lớn nhất. Chiều cao là tần số. Mặc định tính số khoảng theo độ rộng Freedman–Diaconis khi IQR dương. Có thể chọn 2–40 khoảng. Nếu mọi quan sát bằng nhau, chúng thuộc cùng một khoảng suy biến. |
| Ma trận nhiệt | Hai chiều và một số đo, mỗi tọa độ có tối đa một giá trị. Số 0 là quan sát có thật. Ô thiếu được hiển thị bằng màu nền riêng. Bấm hoặc dùng phím mũi tên để chọn ô và đọc trạng thái NULL, có số 0 hoặc thiếu dòng. Trên màn hẹp, dùng các nút chuyển cột với cùng thang màu. Nếu có số âm và dương, thang phân kỳ đặt tâm tại 0. |
| Bong bóng | Hai số đo tọa độ, một số đo không âm làm diện tích và tùy chọn nhóm màu, nhãn. Đường kính tỷ lệ với căn bậc hai của độ lớn tương đối. Diện tích 0 không tạo dấu và tổng số dòng bỏ qua được thông báo. |
| Cột kết hợp đường | Một hạng mục hoặc kỳ và hai chỉ số. Cột và đường dùng chung trục chỉ khi đơn vị được khai báo giống nhau. Có thể thêm một cột cùng đơn vị với cột chính. |
| Bản đồ cây | Tỷ trọng diện tích theo chỉ số quy mô, mỗi cặp nhóm cha–hạng mục một giá trị. Kích thước âm bị từ chối. Kích thước 0 không tạo ô. |

Pivot dữ liệu dài chỉ sắp xếp lại các giá trị theo nhóm, bảo toàn ô trống và từ chối cặp trùng. Nếu cần tổng hợp, thực hiện phép `SUM`, `AVG`, `COUNT` hoặc tính tỷ lệ tại đúng cấp độ trong SQL. Các biểu đồ trung cấp thông báo số quan sát thiếu trường cần thiết và trạng thái snapshot bị giới hạn.

**Thu phóng phân tán và bong bóng.** Dùng **Phóng vùng tập trung** khi xuất hiện hoặc kéo thanh dưới và bên phải để chỉnh từng trục. Vùng gợi ý dùng hàng rào Tukey 1,5 IQR theo từng trục, chỉ xuất hiện nếu còn ít nhất 60% quan sát trong khung và có điểm ngoài. Khi thang đo đang ở **Tự động**, vùng phóng dùng trục tuyến tính để đọc được chênh lệch trong cụm. Nhãn cho biết số điểm trong và ngoài vùng. Tọa độ, giá trị kích thước và dữ liệu nguồn giữ nguyên. **Về toàn miền** khôi phục toàn bộ quan sát. Các điểm có tọa độ trùng vẫn dùng cùng tọa độ và có nút duyệt từng dòng ở hộp chi tiết.

## Level 3

| Biểu đồ | Cấu trúc dữ liệu và cách đọc |
| --- | --- |
| Thác nước | Tên bước, cột thứ tự và thay đổi có dấu. Nếu có cột kiểu bước, `relative` cộng chênh lệch vào tổng trước, `absolute` đặt mức tuyệt đối và `total` đánh dấu tổng đang chạy. Giá trị đầu vào của `total` có thể là NULL, 0 giữ chỗ hoặc số đúng bằng tổng đang chạy. Khi bỏ cột kiểu bước, các bước được xử lý tương đối và biểu đồ thêm tổng cuối. |
| Pareto | Mỗi nhóm có một đóng góp không âm, tổng dương. Cột xếp giảm dần, đường lũy kế dùng trục 0%–100%, đường nét đứt chỉ mốc 80%. |
| Hộp phân phối | Dữ liệu thô cần ít nhất 4 quan sát mỗi nhóm chính hoặc mỗi cặp nhóm chính–nhóm con. Có thể bật lớp điểm quan sát gốc. Nếu SQL trả thống kê thay cho mẫu, chọn các cột râu dưới, Q1, trung vị, Q3, râu trên. Dữ liệu thống kê cần một dòng mỗi nhóm hoặc cặp nhóm, đúng thứ tự râu dưới ≤ Q1 ≤ trung vị ≤ Q3 ≤ râu trên và râu nằm trong ranh giới Tukey 1,5 × IQR. |
| Phễu | Mỗi bước gồm tên, thứ tự tường minh và số nguyên không âm. Bước đầu phải dương, các bước sau không tăng. Xác nhận cùng tập đối tượng đi tuần tự qua các bước. Tooltip hoặc bảng chi tiết cho biết số đối tượng, tỷ lệ so với bước đầu, chuyển đổi và rơi rụng so với bước ngay trước. |
| Diễn biến thứ hạng | Một dòng cho mỗi kỳ–thực thể và cùng tập thực thể trong mọi kỳ. Mặc định, nhóm đồng giá trị nhận cùng hạng theo `RANK()` (1, 1, 3). Nếu gán cột **Hạng đã tính**, ứng dụng đối chiếu toàn bộ kỳ với cùng một quy tắc `RANK()` hoặc `DENSE_RANK()` (1, 1, 2). Hạng 1 nằm trên cùng và tooltip giữ giá trị gốc. |
| Nến OHLC | Một dòng mỗi mốc thời gian, có giá mở, cao, thấp, đóng. Giá cao và thấp bao cả giá mở lẫn đóng. Dùng cột khối lượng không âm nếu query có số khối lượng tương ứng. Dữ liệu giá và khối lượng giữ hai trục riêng. Khi có nhiều nến, thanh zoom thời gian giữ hai vùng thẳng hàng. |
| Bất thường | Ít nhất bảy quan sát ngày liên tiếp. Biểu đồ dùng trung vị toàn khoảng làm đường cơ sở. Nếu MAD dương, hiển thị dải ngưỡng và các điểm vượt ngưỡng. |
| Lịch nhiệt | Tối đa một dòng mỗi ngày trong phạm vi tối đa mười năm lịch. Ô ngày trống, ngày có NULL và ngày có số 0 giữ ý nghĩa riêng khi đối chiếu với bảng. Thang màu dùng cùng miền giá trị cho những năm đang hiển thị, phân kỳ đối xứng quanh 0 khi có số âm và dương. Chọn **Tuần**, **Tháng**, **Năm** hoặc **Tất cả các năm**, rồi dùng ngày và nút kỳ trước/sau. |

**Hộp phân phối.** Với mẫu đã xếp tăng, tứ phân vị dùng nội suy tuyến tính tại chỉ số `(n − 1) × p` với `p = 0,25; 0,5; 0,75`. IQR là Q3 trừ Q1. Râu kết thúc tại quan sát ngoài cùng vẫn nằm trong Q1 − 1,5 × IQR hoặc Q3 + 1,5 × IQR. Điểm vượt râu hiện riêng. Khi dùng thống kê đã tính, dãy 5 trường không chứa dữ liệu điểm ngoài râu nên hình chỉ có hộp và râu. [NIST về hộp phân phối](https://itl.nist.gov/div898/handbook/eda/section3/boxplot.htm).

**Khoảng lịch.** Tuần chạy từ thứ Hai đến Chủ nhật. Tháng bao gồm ngày nhuận và năm dùng toàn bộ phạm vi tháng 1–12. Đổi khoảng xem giữ nguyên giá trị theo ngày và thang màu chung. Trên màn hẹp mặc định mở tháng cuối. Khi mở năm, cuộn ngang bên trong đồ thị để giữ kích thước ô. Muốn so sánh doanh số theo tuần/tháng bằng một giá trị tổng hợp mỗi kỳ, dùng SQL nhóm theo kỳ với định nghĩa đo đã chọn, rồi vẽ cột hoặc đường.

**Bất thường.** MAD là trung vị các khoảng cách tuyệt đối tới trung vị. Ngưỡng quyết định là `3,5 × MAD / 0,6745` về hai phía của trung vị, tương đương modified z-score có độ lớn trên 3,5. Nếu MAD bằng 0, biểu đồ chỉ có đường quan sát và đường cơ sở. Cờ là tín hiệu để kiểm tra dữ liệu và phụ thuộc vào khoảng thời gian đã chọn. [NIST về modified z-score](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm).

**SQL và ngữ nghĩa.** `LAG` có thể lấy chênh lệch kỳ để dựng waterfall. Để dựng phễu mua lại, cố định cohort khách hàng, dùng cùng khóa đếm và khoảng thời gian ở mỗi bước. Để dựng nến, tính mở/đóng theo thứ tự giao dịch, dùng khóa giao dịch phá hòa khi timestamp trùng. Histogram và hộp phân phối dữ liệu thô cần quan sát gốc ở grain tương ứng, ví dụ một dòng mỗi hóa đơn.

## Vẽ nhiều chuỗi và dùng nhiều trục

- Với dữ liệu rộng, mỗi dòng là một kỳ hoặc hạng mục và mỗi cột số là một chuỗi. Trong **Thiết lập cột**, kiểu **Đường**, **Cột** và **Cột theo nhóm** cho chọn tối đa 24 cột số. Các chuỗi cùng đơn vị dùng chung một trục giá trị. Có tối đa ba đơn vị trên cùng biểu đồ.
- Đơn vị từ semantic model được dùng khi metadata xác nhận được công thức của đúng chỉ số. Với cột chưa có đơn vị, có thể khai báo đơn vị hiển thị của chuỗi. Cấu hình này chỉ áp dụng cho lần xem biểu đồ, không quy đổi số, ghi lại SQL hoặc sửa metadata warehouse. Chẳng hạn, dùng USD cho tổng hóa đơn và “hóa đơn” cho số lượng hóa đơn để giữ riêng trục tiền và trục đếm.
- Với dữ liệu dài, đặt một cột đổi theo kỳ/hạng mục, một cột nhóm và một cột giá trị. Biểu đồ trải nhóm thành chuỗi, giữ NULL ở tổ hợp chưa có quan sát. Chú giải cuộn trên màn rộng. Khi vùng biểu đồ rộng dưới 500 px, mở **Ẩn hoặc hiện chuỗi** để đọc tên đầy đủ và bật/tắt từng chuỗi. Mở **Xem dữ liệu truy vấn** để đọc đủ giá trị gốc.
- Khi vùng biểu đồ rộng dưới 500 px, biểu đồ nhiều đơn vị mặc định mở một trục. Trong **Đơn vị trên biểu đồ**, chọn trục khác hoặc **Tất cả đơn vị**. Trên màn rộng, mặc định mở đủ trục. Rê chuột lên mốc giữ nguyên độ đậm của các chuỗi đang hiển thị.
- Biểu đồ cột chồng và diện tích yêu cầu các chuỗi cùng đơn vị. Chọn chồng theo tổng cho các phần cộng được về mặt nghiệp vụ. Tỷ lệ hoặc số đếm khác mẫu số cần được so sánh trên trục riêng hoặc trong biểu đồ riêng.

**Kịch bản đối chiếu Chinook.** Trên PostgreSQL, truy vấn 24 quốc gia theo 5 năm trả 101 dòng quan sát, tổng 2.328,60 USD. Trong 120 tổ hợp năm–quốc gia có 19 tổ hợp không có dòng. Với tập bảy quốc gia dẫn đầu toàn kỳ, truy vấn trả 35 dòng và tổng 1.571,80 USD. Truy vấn có hai đơn vị trong năm 2025 trả 12 tháng và tổng 450,58 USD qua 80 hóa đơn. Tháng 1 có 37,62 USD và 7 hóa đơn. Các số đó được đối chiếu từ SQL. [Ba câu SQL có thể chạy lại](../evidence/visualization/multiseries-qa.sql).

## Giới hạn và mã nguồn

Snapshot biểu đồ đọc tối đa 1.000 dòng và 5 MiB. Tỷ trọng và nhóm nâng cao kiểm tra snapshot đầy đủ trước khi vẽ. Dữ liệu có quá nhiều nhóm hoặc phép đo vượt độ chính xác của trục số được báo rõ. Dùng bảng hoặc điều kiện SQL phù hợp để đối chiếu giá trị gốc.

[Kiểm toán 22 kiểu và nguồn thư viện](visualization-audit.md) · [Đối chiếu với gallery và phương pháp thống kê](visualization-gallery-review.md) · [Câu hỏi, SQL và ảnh Chrome](../evidence/visualization/README.md) · [Quy trình báo cáo doanh thu qua nhiều SQL](monthly-report.md).
