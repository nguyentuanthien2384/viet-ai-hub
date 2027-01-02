# Bảo mật Viet AI Hub

## Báo cáo riêng

Dùng mục **Security → Report a vulnerability** trên kho GitHub nếu đã bật, hoặc liên hệ trực tiếp người quản lý kho bằng kênh riêng của tổ chức. Ghi phiên bản, chức năng bị ảnh hưởng, thời gian UTC và mã yêu cầu. Dùng dữ liệu giả để mô tả cách tái hiện. Tránh đăng mã khai thác, khóa, cookie, nội dung người dùng và tệp cấu hình lên issue công khai.

## Quản lý và xoay vòng khóa

Chính sách đề xuất cho người vận hành bản triển khai này.

- Tách khóa và tài khoản dịch vụ giữa dev, staging, production. Lưu trong kho bí mật hoặc tệp riêng với quyền tối thiểu. Cấm đưa khóa vào mã nguồn, biến `NEXT_PUBLIC_*`, tham số dòng lệnh và ảnh chụp.
- Ghi chủ sở hữu, quyền, ngày cấp, ngày xoay và ngày hết hạn của từng khóa. Kiểm kê hàng tháng. Xoay khóa nhà cung cấp, OAuth, khóa liên dịch vụ và bí mật phiên ít nhất mỗi 90 ngày hoặc sớm hơn nếu nơi cấp yêu cầu. Xoay ngay khi nghi rò rỉ hoặc quyền quản trị thay đổi.
- Tạo khóa thay thế với quyền cần thiết, thử trên môi trường riêng, cập nhật cấu hình và khởi động lại dịch vụ dùng khóa. Kiểm tra readiness, đăng nhập và chức năng liên quan. Thu hồi khóa cũ, xác nhận khóa cũ không còn hiệu lực và ghi lại kết quả. Khi phát hiện lộ khóa, ưu tiên thu hồi và cô lập ngay.
- Đổi `HUB_SERVICE_TOKEN` đồng thời trên Next.js, Express và Flask trong cửa sổ bảo trì. Đổi `NEXTAUTH_SECRET` sẽ làm phiên hiện tại mất hiệu lực. Thông báo trước và kiểm tra đăng nhập lại. Với MongoDB có volume sẵn, đổi mật khẩu người dùng trong DB và cập nhật URI của ứng dụng theo cùng kế hoạch. Thay giá trị khởi tạo trong Compose đơn lẻ không cập nhật tài khoản đã tồn tại.
- Sau sự cố, kiểm tra chi phí và nhật ký, xác định phạm vi truy cập, lưu bằng chứng đã che dữ liệu và kiểm tra bản sao lưu. Khi xoay khóa kho backup, thử phục hồi trước khi bỏ khóa cũ.

## Kiểm soát vận hành

Chạy `npm run test:secrets` trước khi push. Lệnh yêu cầu Gitleaks trên PATH hoặc bản 8.30.1 tại `%LOCALAPPDATA%\Programs\Gitleaks\8.30.1\gitleaks.exe` trên Windows. Lệnh quét mọi nhánh và tag cục bộ cùng bản sao tạm của các tệp đang được Git theo dõi hoặc chưa bị ignore. Các tệp riêng đã được ignore như `.env` không thuộc phạm vi quét. Hook pre-commit kiểm tra riêng phần staged. Quét toàn bộ vẫn cần thiết khi thay đổi lịch sử hoặc chạy hook mà máy chưa cài Gitleaks.

Gitleaks quét lịch sử khi push vào master, mở PR, tạo tag bản phát hành và hàng tuần. Rà soát từng ngoại lệ trong `.gitleaksignore`. Workflow audit phụ thuộc chạy riêng hằng tuần. Bảo vệ log `admin_audit` và chỉ chuyển sang hệ thống thu thập log được cấp phép. Các sự kiện này chứa định danh giả danh hóa. Thiết lập quyền đọc, thời hạn lưu và cảnh báo tại nơi triển khai.

Dùng HTTPS. Chỉ công khai reverse proxy. Chặn đường truy cập trực tiếp đến Express, RAG và MongoDB. Tắt fallback nếu chính sách dữ liệu chưa cho phép chuyển nội dung sang nhà cung cấp thứ hai. Xem [hướng dẫn vận hành](deploy/OPERATIONS.md) và [cấu hình `CHAT_FALLBACK_PROVIDER`](backend/.env.example).
