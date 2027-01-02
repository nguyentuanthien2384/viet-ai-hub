# Vận hành Viet AI Hub

## Trước khi nâng cấp

Phiên cũ thiếu phiên bản tài khoản sẽ bị từ chối. Thông báo người dùng đăng nhập lại. Tạo ít nhất một tài khoản local có mật khẩu đã lưu an toàn trước khi thay đổi OAuth. Lưu bản sao cấu hình và dữ liệu trước khi nâng cấp.

Với cài đặt mới, [prepare.mjs](./prepare.mjs) sinh `MONGO_AUTH_PASSWORD` và [init-db.js](./init-db.js) tạo user riêng chỉ có quyền `readWrite` trên `hub_auth`. Với VPS đã có volume MongoDB, tệp khởi tạo sẽ không chạy lại. Từ gốc dự án, dùng Bash để thêm mật khẩu ngẫu nhiên vào tệp hiện có, rồi tạo user trong lần bảo trì đầu tiên. Chuẩn bị image mới trước khi dừng dịch vụ. Giữ nguyên các mật khẩu MongoDB cũ.

```bash
umask 077
test -f deploy/.env || exit 1
if ! grep -q '^MONGO_AUTH_PASSWORD=' deploy/.env; then
  printf '\nMONGO_AUTH_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> deploy/.env
fi
hub_compose() {
  docker compose --env-file deploy/.env -f deploy/compose.yaml "$@"
}
hub_compose config --quiet
hub_compose stop proxy frontend backend rag-service
hub_compose up -d --wait mongo
hub_compose exec -T mongo mongosh --quiet --eval '
  db.getSiblingDB("admin").auth("hub_admin",process.env.MONGO_INITDB_ROOT_PASSWORD)
  const auth=db.getSiblingDB("hub_auth")
  if (!auth.getUser("hub_auth")) auth.createUser({
    user:"hub_auth",pwd:process.env.MONGO_AUTH_PASSWORD,
    roles:[{role:"readWrite",db:"hub_auth"}]
  })
'
hub_compose up -d --wait --wait-timeout 1200
```

Kiểm tra `/api/ready` và đăng nhập. Nếu user MongoDB đã tồn tại, xác minh mật khẩu khớp với vault. Không chạy lại script tạo toàn bộ cơ sở dữ liệu. Không hạ phiên bản frontend về phiên bản chỉ đọc tệp CLI sau khi đổi mật khẩu hoặc khóa tài khoản vì như vậy sẽ bỏ qua trạng thái trong MongoDB.

Khi nâng cấp P1, mọi kho tài liệu chưa được phân quyền chỉ cho phép admin tra cứu. Vào **Trợ lý tri thức RAG → Quản lý nguồn tri thức → Phân quyền phòng ban và dự án** để cấp quyền và kiểm tra bằng tài khoản thường trước khi mở lại cho người dùng. Catalog sản phẩm vẫn được dùng chung. Xem [hướng dẫn P1](../docs/P1.md).

Trong bản sao lưu, giữ đồng bộ `hub_catalog.knowledge_teams` với các nguồn tài liệu và tài khoản. Thư viện ảnh và âm thanh dùng GridFS trong `hub_auth`. Cần giữ cả `media.files`, `media.chunks` và `conversations` khi phục hồi. Theo dõi dung lượng MongoDB và kho sao lưu khi có nhiều tệp.

## Tài khoản và quyền

- Khi chạy trực tiếp, đặt `HUB_AUTH_MONGODB_URI` trong `frontend/.env.local` trỏ tới database riêng cho xác thực. Chạy `npm run check:production`. Compose đã truyền biến này cho frontend. Khi đã cấu hình, lỗi MongoDB sẽ chặn đăng nhập và sử dụng phiên. Dev hoặc demo HTTP trên localhost không cấu hình MongoDB dùng bộ đếm trong RAM và không thể đổi mật khẩu hay quản lý tài khoản.
- Tạo tài khoản local theo [hướng dẫn VPS](./README.md). Đặt `HUB_ADMIN_USERS=quantri,ops` cho các tên local đã tạo và kiểm soát. Danh sách mặc định trống. Chỉ quản trị qua cấu hình máy chủ mới được thay danh sách này. Khi cấp quyền mới, thu hồi phiên của người dùng trước khi cấp.
- Mở `/account` để thay mật khẩu local bằng mật khẩu hiện tại. Mật khẩu mới dài 12–256 ký tự. Admin có thể khóa, mở khóa, thu hồi phiên hoặc đặt lại mật khẩu cho tài khoản thường. Với tài khoản OAuth, đổi mật khẩu tại nhà cung cấp. Admin không thể khóa hoặc đặt lại mật khẩu admin khác qua trang web. Bàn giao mật khẩu đặt lại bằng kênh riêng, yêu cầu đổi ngay.
- Mỗi lần thay đổi tăng phiên bản phiên. Proxy và NextAuth kiểm tra lại trên máy chủ. Tệp CLI vẫn là điều kiện đăng nhập local, mật khẩu mới nằm trong MongoDB ở dạng băm scrypt. Sau 5 lần sai trong 60 giây, lần tiếp theo bị chặn đến cuối cửa sổ. Mở khóa thủ công xóa bộ đếm.

## OAuth

Đặt các biến sau ở frontend hoặc trong `deploy/.env`. Ví dụ dưới đây chỉ minh họa định dạng. Xóa các mục không dùng và chỉ cho phép tên miền thuộc quyền kiểm soát của tổ chức.

```dotenv
OAUTH_ALLOWED_EMAILS=person@gmail.com,support@example.org
OAUTH_ALLOWED_DOMAINS=staff.example.org
```

Cấp thêm cặp `GITHUB_ID` và `GITHUB_SECRET`, hoặc `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET`. Đăng ký URL callback HTTPS tương ứng tại `/api/auth/callback/github` hoặc `/api/auth/callback/google`. Khởi động lại frontend khi đổi biến. Với Compose chạy `hub_compose up -d --wait frontend`.

Email hoặc tên miền phải khớp chính xác sau khi bỏ khoảng trắng và chuyển chữ thường. Không dùng ký tự đại diện, dấu @ trước domain hoặc tự động cho phép miền con. Danh sách trống hoặc có mục sai định dạng tắt cả hai provider. Token cũ bị từ chối nếu không còn khớp hoặc provider đã tắt. Dùng chức năng khóa để chặn riêng một tài khoản thuộc miền đang được phép.

Google yêu cầu `email_verified` và địa chỉ Gmail hoặc miền Workspace khớp `hd`. Xem [xác minh danh tính Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). GitHub yêu cầu email chính đã xác minh theo [API email GitHub](https://docs.github.com/en/rest/users/emails#list-email-addresses-for-the-authenticated-user). Khi không thể kiểm tra, yêu cầu đăng nhập bị từ chối.

## Giám sát và ứng phó sự cố

| Đường dẫn | Quyền và nội dung |
| --- | --- |
| `/api/ready` | Công khai, `ready` và HTTP 200 hoặc 503. Kiểm tra cả upstream và kho xác thực. |
| `/api/backend/health`, `/api/rag/health` | Công khai chỉ có `status` và `service`. Đã đăng nhập có thêm trạng thái tính năng. |
| Health với `?details=1` | Admin có thể xem provider và tên biến thiếu. Truy cập trực tiếp Express hoặc Flask cần `X-Hub-Service` hợp lệ để xem chi tiết. |
| `/api/account/metrics` | Chỉ admin. Trang `/account` hiển thị số lượt, độ trễ trung bình, 5xx, lỗi nhà cung cấp và số lần chặn theo quota. Mỗi tiến trình giữ số liệu từ lúc khởi động. |

Dùng `X-Request-ID` trong phản hồi để tìm cùng yêu cầu trong log JSON của Next.js và dịch vụ tương ứng. API chỉ ghi mẫu đường dẫn, mã trạng thái, thời gian và phân loại kết quả. Không chèn cookie, email, nội dung, URL đầy đủ hay exception vào bản ghi. Với 503 kéo dài, kiểm tra healthcheck từng container, quyền MongoDB, vector danh mục và khóa cấu hình. Khi gặp 429, phân biệt `quota` với `provider_error`. Tôn trọng `Retry-After`.

Để bật báo lỗi, cấp `HUB_SENTRY_DSN` HTTPS của dự án Sentry hoặc GlitchTip cho frontend. Mặc định không gửi dữ liệu. Frontend gửi sự kiện tổng hợp cho 5xx, 402 và 429, giới hạn một lần mỗi phút cho mỗi cặp đường dẫn và mã trạng thái trong một tiến trình. Tạo cảnh báo khi có issue mới hoặc lỗi lặp lại, chọn kênh trực trong dự án giám sát. Kiểm tra log `tracking_unavailable` nếu không nhận sự kiện. Đặt giám sát bên ngoài cho `/api/ready` để phát hiện cả trường hợp frontend ngừng hoạt động.

## Sao lưu ngoài VPS

Cài Node.js 24, Docker Compose và Restic trên VPS. Dùng repository riêng ngoài VPS, chẳng hạn SFTP hoặc S3. Chuẩn bị `/etc/viet-hub/backup.env` và tệp mật khẩu với quyền 0600. Giữ bản sao mật khẩu Restic và cấu hình triển khai trong vault độc lập.

```dotenv
RESTIC_REPOSITORY=sftp:backup@backup.example.org:/archives/viet-ai-hub
RESTIC_PASSWORD_FILE=/etc/viet-hub/restic-password
```

Xác thực máy chủ SSH, cấu hình khóa và kiểm tra kết nối từ tài khoản chạy timer. Trong shell quản trị, nạp biến môi trường rồi khởi tạo một lần cho repository mới. Điều chỉnh `WorkingDirectory` và đường dẫn Node trong unit nếu cài ở vị trí khác.

```bash
set -a
. /etc/viet-hub/backup.env
set +a
restic init
node deploy/recovery.mjs backup
restic snapshots --tag viet-ai-hub
restic check
install -m 0644 deploy/viet-hub-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now viet-hub-backup.timer
systemctl list-timers viet-hub-backup.timer
```

Timer chạy mỗi ngày lúc 03:15 giờ máy chủ, có thể trễ thêm 10 phút. Job dùng `mongodump` cho ba database và sao chép tệp tài khoản vào thư mục tạm riêng, cần đủ dung lượng trên ổ đĩa. Restic mã hóa trước khi tải lên, giữ 7 bản ngày, 4 bản tuần và 6 bản tháng theo host và tag. Đặt cảnh báo khi unit thất bại hoặc quá 26 giờ không có snapshot mới. Xem `journalctl -u viet-hub-backup.service`. Model cache có thể tải lại. Các khóa cấu hình và chứng chỉ cần quản lý riêng.

Bản định kỳ là bản sao logic khi hệ thống đang chạy. Các thay đổi trong lúc sao lưu có thể thuộc các thời điểm khác nhau trên MongoDB standalone. Trước chuyển đổi cần tính nhất quán, ngừng ghi, dừng proxy, frontend, backend và RAG, giữ MongoDB chạy, sao lưu rồi khởi động lại. Xem [giới hạn của mongodump](https://www.mongodb.com/docs/database-tools/mongodump/).

## Khôi phục khi có sự cố

1. Cô lập hệ thống gặp lỗi, dừng ghi và giữ nguyên volume gốc. Trên máy phục hồi riêng, chuẩn bị cùng phiên bản phần mềm, cấu hình và các image. Dùng `NEXTAUTH_SECRET` mới để vô hiệu hóa JWT cũ. Nạp biến Restic như trên, chạy `restic snapshots --tag viet-ai-hub` và `restic check --read-data`.
2. Khởi tạo MongoDB trống bằng `hub_compose up -d --wait mongo`. Kiểm tra không có tiến trình khác ghi vào volume. Chạy `node deploy/recovery.mjs restore ID_SNAPSHOT` với ID dạng hex từ danh sách. Lệnh kiểm tra snapshot, từ chối dữ liệu đã có và không dùng `--drop`. Nếu lỗi giữa chừng, giữ lại để chẩn đoán rồi thử lại trên đích trống khác.
3. Đối chiếu số sản phẩm, tài khoản, khóa và các lần đặt lại mật khẩu kể từ snapshot. Áp dụng lại thay đổi bảo mật còn thiếu trước khi mở dịch vụ. Chạy `hub_compose up -d --wait --wait-timeout 1200`, kiểm tra `/api/ready`, đăng nhập và kiểm tra một tài khoản khóa. Chỉ chuyển lưu lượng khi các bước đều đạt.
4. Diễn tập định kỳ. Lệnh `npm run test:docker -- --recovery` dùng Restic cục bộ, hai dự án Compose và dữ liệu giả để kiểm tra sao lưu, phục hồi và từ chối ghi đè. Lệnh này không kiểm tra kết nối lưu trữ từ VPS.

## CI

[CI](../.github/workflows/ci.yml) chạy trên pull request, push vào master và khi kích hoạt thủ công. Sau lần chạy thành công đầu tiên, thêm required status check `CI passed` cho master trong Rulesets. Giữ quy tắc cấm xóa nhánh và force-push. Pipeline chỉ build, kiểm tra và dọn môi trường thử. Không dùng khóa production hoặc triển khai tự động lên VPS.

[Dependabot](../.github/dependabot.yml) theo dõi npm, pip, Dockerfile và GitHub Actions hàng tuần. [Dependency audit](../.github/workflows/audit.yml) chạy riêng vào thứ Hai lúc 02:21 UTC. Theo dõi kết quả trong Actions và Dependabot Alerts.
