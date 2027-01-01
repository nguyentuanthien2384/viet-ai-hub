# Kiểm thử tải Viet AI Hub ngày 31/12/2026

**Đạt 14.400/14.400 yêu cầu trong 80,37 giây với tối đa 120 yêu cầu đang xử lý.** Độ trễ p95 là 866 ms, p99 là 991 ms. Số liệu này đo ứng dụng trên máy phát triển với nhà cung cấp AI mô phỏng. Cần đo lại hạn mức nhà cung cấp và độ trễ từ người dùng đến VPS trước khi cam kết mức phục vụ.

## Phạm vi

- Máy Windows, Core i7-7920HQ, 8 luồng xử lý, khoảng 16 GiB RAM. Bộ tạo tải và máy chủ dùng chung máy. Next.js chạy bản build standalone. Có 120 tài khoản thử đăng nhập NextAuth theo nhóm ba tài khoản trước khi đo. Tải được phát qua HTTP nội bộ đến Next.js, Express và Waitress. Không đo 120 lượt đăng nhập đồng thời.
- MongoDB thật lưu phiên, khóa, hạn mức và danh mục tạm gồm 12 sản phẩm có vector giả lập 768 chiều. Hệ thống vẫn thực hiện truy vấn và tính độ tương đồng. Mỗi đợt dùng cơ sở dữ liệu riêng và xóa cơ sở dữ liệu đó sau khi chạy.
- API nhà cung cấp được mô phỏng với độ trễ 35 ms. SlimSAM và bộ dựng video trả dữ liệu mẫu. Đầu ra TTS là 96.044 byte WAV. Ảnh và video có kích thước nhỏ. Bộ thử kiểm tra cả dữ liệu trả về và mã HTTP. Giới hạn mỗi tài khoản trong bài tải được đặt thành 120 yêu cầu/phút/dịch vụ. Docker sản xuất mặc định là 30.
- Bài tải khép kín phát yêu cầu mới khi có phản hồi. Video gửi tuần tự vì chỉ có một bộ dựng trong một tiến trình. Các công cụ còn lại chia sẻ số lượt đồng thời còn lại. Bài kiểm tra gửi video cùng lúc được tính riêng. Chỉ số yêu cầu/giây tính trên toàn bộ giai đoạn, kể cả thời gian chờ luồng video cuối cùng.

## So sánh trước và sau

| Mức đồng thời tối đa | Yêu cầu mỗi đợt | p95 trước | p95 sau | p99 sau | Lượt/giây sau |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 16 | 288 | 168 ms | 157 ms | 206 ms | 198,5 |
| 64 | 1.152 | 569 ms | 532 ms | 623 ms | 174,4 |
| 120 | 2.880 | 1.070 ms | 905 ms | 960 ms | 177,8 |

Cả hai lượt đạt 4.320/4.320. Sau khi chuyển âm thanh sang Base64 và điều chỉnh mức nén, p95 của TTS trên ba giai đoạn giảm từ 1.197 xuống 982 ms. Đỉnh RSS của Express giảm từ 270 xuống 139,9 MiB. p50 toàn bộ tăng từ 247 lên 258 ms. Mỗi cấu hình đo một đợt, nên mức chênh lệch có thể thay đổi giữa các lần chạy.

[Số liệu trước tối ưu](./reports/2026-12-31-baseline.json) · [Sau tối ưu](./reports/2026-12-31-optimized.json)

## Đợt 14.400 yêu cầu

| Công cụ | Lượt đạt | p50 | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| Chat | 1.200 | 261 | 342 | 523 |
| Trợ lý lập trình | 1.200 | 261 | 341 | 525 |
| Hội thoại đa phiên | 1.200 | 271 | 350 | 560 |
| Smart HR | 1.200 | 262 | 337 | 530 |
| Tạo ảnh và biến thể | 1.200 | 262 | 343 | 535 |
| Phác thảo thành ảnh | 1.200 | 263 | 340 | 528 |
| Thay vật thể | 1.200 | 263 | 342 | 527 |
| Đọc văn bản | 1.200 | 887 | 1.078 | 1.414 |
| Phiên âm | 1.200 | 263 | 341 | 525 |
| RAG | 1.200 | 256 | 336 | 480 |
| Phân vùng ảnh | 1.200 | 254 | 333 | 478 |
| Video | 1.200 | 41 | 262 | 312 |

Các cột p50, p95 và p99 dùng mili giây. Ví dụ, p95 bằng 866 ms nghĩa là 95% yêu cầu hoàn thành trong 866 ms hoặc nhanh hơn. Bộ tạo tải ghi nhận đỉnh RSS 922,2 MiB cho Next.js, 167,1 MiB cho Express và 95,4 MiB cho Waitress. Các đỉnh có thể xuất hiện ở những thời điểm khác nhau. Các số này chưa bao gồm MongoDB, trọng số mô hình hay quá trình dựng video thật. Waitress ghi nhận lúc phải xếp hàng. Không có yêu cầu hợp lệ nào thất bại.

### Các tình huống tranh chấp và phục hồi

| Tình huống | Kết quả |
| --- | --- |
| 24 lượt dựng video đồng thời | 1 lượt chạy, 23 lượt nhận HTTP 409 `VIDEO_BUSY` kèm `Retry-After` |
| 12 tin nhắn cùng phiên | 1 lượt ghi, 11 lượt nhận HTTP 409 |
| Một tài khoản đã chạm hạn mức | HTTP 429 kèm `Retry-After`, tài khoản khác vẫn thành công |
| Sau đợt tải đột biến | 12/12 công cụ nhận yêu cầu mới thành công |

[Số liệu chi tiết](./reports/2026-12-31-soak.json). Thời gian chạy chưa đủ để kết luận về rò rỉ bộ nhớ trong nhiều giờ, sự cố hạ tầng hay công suất dựng phim hàng loạt.

## Các kiểm tra bổ sung

- Docker Desktop chạy container Linux x86-64 trên máy phát triển. Đã dựng ba image, khởi động Caddy, Next.js, Express, Waitress và MongoDB. Cả hai lượt thử đạt 55/55 ca HTTP qua chứng chỉ TLS nội bộ. Lượt thứ hai dùng mô hình SBERT và SlimSAM thật từ bộ nhớ đệm, nhập một sản phẩm thử và kiểm tra mặt nạ 320 × 240. Kiểm tra container dùng khóa AI giả.
- 66/66 kiểm thử tự động, gồm 8 ca thiết lập, 28 ca Node.js của API và 30 ca Python. Kiểm tra MongoDB dùng chung và kiểm tra sẵn sàng đều đạt. Build 112/112 trang, TypeScript và lint đạt.
- Giao diện đạt 13/13 luồng ở ba chế độ gồm thiếu khóa, mô phỏng cơ bản và mô phỏng UniversalAI. Cả hai lượt kiểm tra di động đạt 14/14 trang.
- Sau thay đổi về âm thanh, đã gọi Gemini TTS và phiên âm thật. Nội dung phiên âm khớp toàn bộ câu thử sau khi chuẩn hóa dấu câu và chữ hoa. Kết quả 12/12 với nhà cung cấp thật ở lần kiểm thử chức năng trước là phép thử riêng.
- Chưa triển khai trên VPS hoặc xác minh DNS và chứng chỉ công khai. Cần kiểm tra phục hồi bản sao lưu và theo dõi tài nguyên trên hạ tầng đích.

## Cách chạy lại

Từ thư mục gốc, cài thư viện JS và Python, bật MongoDB ở `127.0.0.1:27017` và build frontend. Có thể cài thêm `psutil` vào `rag-service/.venv` để lấy số liệu bộ nhớ và CPU. Các lệnh dưới đây không gọi API AI trả phí. Đặt `HUB_LOAD_REPORT` thành đường dẫn tệp JSON mới trước mỗi lần chạy nếu muốn lưu kết quả.

```sh
npm run test:load -- --smoke
npm run test:load
npm run test:load -- --soak
```

[Hướng dẫn triển khai Docker trên VPS](./README.md)
