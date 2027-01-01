# Viet AI Hub trên VPS Linux

Gói này dùng Docker Compose trên một máy chủ Linux x86-64. Caddy nhận HTTPS, Next.js xử lý đăng nhập và chuyển tiếp yêu cầu, Express phục vụ các công cụ AI, Waitress chạy Flask và MongoDB lưu danh mục, phiên cùng hạn mức. FFmpeg, SlimSAM và bộ tạo vector chạy bằng CPU. Chỉ Caddy công bố cổng ra ngoài. Tất cả lệnh dưới đây chạy từ thư mục gốc của dự án.

Xem [kết quả đo tải và phạm vi kiểm tra](./LOAD-REPORT.md) để chọn thông số khởi đầu và lên kế hoạch thử trên VPS.

## Chuẩn bị máy chủ

1. Dùng VPS có Docker Engine và Docker Compose v2 trở lên. Có thể bắt đầu thử với 4 vCPU, 8 GiB RAM và 30 GiB đĩa trống. Đây là cấu hình đề xuất, cần đo lại với dữ liệu và lưu lượng thực tế. Build tuần tự để giảm bộ nhớ đỉnh. Nếu máy nhỏ, build trên máy riêng cùng kiến trúc.
2. Trỏ DNS của tên miền tới VPS, kiểm tra cả bản ghi AAAA nếu có. Cho phép TCP 80 và 443 tới Caddy. Giới hạn SSH theo quy định quản trị. Xem [điều kiện cấp chứng chỉ Caddy](https://caddyserver.com/docs/automatic-https).
3. Đưa mã nguồn lên VPS bằng kênh riêng. Giữ nguyên các tệp mới trong `scripts`, `backend`, `frontend`, `rag-service` và `deploy`. Loại trừ `.env*` chứa khóa, kho người dùng, `.venv`, `node_modules`, `.next`, `docs` và mọi bản sao lưu. Tránh đưa tệp Word chứa khóa lên máy chủ. Cấp biến môi trường mới từ kho bí mật trên VPS. Tệp DPAPI của Windows chỉ dùng trên máy Windows gốc.

## Thiết lập lần đầu

Chạy trong Bash. Nếu hai biến đã được cấp từ vault, bỏ qua hai dòng `read`. Đổi `hub.example.org` thành tên miền bạn sở hữu. Dùng Node trong container để tạo cấu hình nếu VPS chưa có Node. Tệp `deploy/.env` được tạo với quyền 0600, có mật khẩu riêng cho quản trị MongoDB và ứng dụng, khóa NextAuth và khóa giữa các dịch vụ. Lệnh không ghi đè tệp cũ.

```bash
umask 077
read -rsp 'UniversalAI Gateway key ' GWAI_API_KEY && echo
read -rsp 'Gemini key ' GEMINI_KEY && echo
export GWAI_API_KEY GEMINI_KEY
docker run --rm --user "$(id -u):$(id -g)" -e GWAI_API_KEY -e GEMINI_KEY \
  -v "$PWD/deploy:/deploy" node:24-alpine node /deploy/prepare.mjs hub.example.org
unset GWAI_API_KEY GEMINI_KEY
docker compose --env-file deploy/.env -f deploy/compose.yaml config --quiet
```

Giữ bản sao mã hóa của `deploy/.env` ở nơi khác. Không dán nội dung tệp hoặc kết quả `docker compose config` đầy đủ vào báo lỗi. Biến môi trường trong shell có thể ghi đè giá trị trong tệp. Các tài khoản được quyền quản trị Docker có thể đọc cấu hình container.

Dùng hàm sau trong mỗi phiên Bash để chọn đúng cấu hình. Những lệnh bên dưới giả định đang ở thư mục gốc.

```bash
hub_compose() {
  docker compose --env-file deploy/.env -f deploy/compose.yaml "$@"
}
hub_compose build backend
hub_compose build rag-service
hub_compose build frontend
hub_compose up -d --wait mongo
read -rsp 'Mật khẩu tài khoản đầu tiên, ít nhất 12 ký tự ' HUB_NEW_PASSWORD && echo
export HUB_NEW_PASSWORD
hub_compose run --rm -T -e HUB_NEW_PASSWORD account quantri
unset HUB_NEW_PASSWORD
```

Tài khoản `quantri` chỉ là tên ví dụ để đăng nhập. Lệnh tạo mới sẽ từ chối ghi đè tài khoản đã có. Dịch vụ `account` không có kết nối mạng. Volume tài khoản được gắn chỉ đọc vào Next.js.

## Nạp sản phẩm và khởi động

Chuẩn bị một mảng JSON UTF-8 theo mẫu dưới đây, thay các giá trị bằng dữ liệu thật. Giữ tệp ở ngoài thư mục triển khai. Cần SKU duy nhất, tiêu đề và giá. Hai trường cuối có thể bỏ trống. Hệ thống tự tạo vector và cập nhật theo SKU, giữ nguyên các SKU vắng mặt trong tệp. Chế độ tìm kiếm cục bộ giới hạn 5.000 sản phẩm và tệp 16 MiB.

```json
[
  {
    "sku": "SP-001",
    "title": "Tên sản phẩm",
    "current_price": "Giá bán",
    "color_options": ["Xanh"],
    "product_promotion": ""
  }
]
```

```bash
hub_compose run --rm -T rag-service python import_catalog.py < /srv/private/products.json
hub_compose up -d --wait --wait-timeout 1200
hub_compose ps
curl -fsS https://hub.example.org/api/ready
```

Ở lần đầu, VPS cần tải mô hình từ Hugging Face và lưu vào volume `model-cache`. Flask nạp mô hình trước khi phục vụ. Next.js đợi hai API sẵn sàng rồi Caddy mới khởi động. [Docker Compose quản lý thứ tự khởi động theo healthcheck](https://docs.docker.com/compose/how-tos/startup-order/). Nếu mô hình tải chậm, xem `hub_compose logs rag-service` và kiểm tra khả năng truy cập Hugging Face.

HTTP 200 cùng `{"ready":true}` xác nhận dịch vụ có cấu hình, truy cập được MongoDB và có sản phẩm chứa vector. Phép thử này không gọi AI tính phí. Trước khi mở truy cập rộng, đăng nhập qua HTTPS và kiểm thử một yêu cầu thật trên mỗi công cụ. Kiểm tra giá sản phẩm, micrô, tệp tải về và dự toán chi phí của khóa. Mỗi lượt dựng video dùng một yêu cầu Claude, một Gemini TTS và ba GPT Image. Chỉ một video được dựng đồng thời trên mỗi tiến trình.

## Vận hành và khôi phục

- Theo dõi `/api/ready`, tỷ lệ HTTP 429, 503, 5xx, thời gian p95 theo công cụ, CPU, bộ nhớ và đĩa. Dùng `hub_compose logs --tail 100 backend rag-service frontend` và `docker stats`. Chủ động thiết lập cảnh báo bên ngoài. Compose tự khởi động lại tiến trình bị thoát. Trạng thái unhealthy cần được điều tra.
- Mặc định mỗi người dùng có 30 yêu cầu/phút tại từng API. Có thể chỉnh `AI_REQUESTS_PER_MINUTE`, `AI_MAX_INFLIGHT` và `RAG_THREADS` trong `deploy/.env`. Thay đổi sau khi đo lại tải trên VPS. Tôn trọng `Retry-After`. Tránh tự động gửi lại yêu cầu AI có tính phí khi chưa rõ trạng thái.
- Khi cập nhật, lưu bản cấu hình và phiên bản nguồn cũ. Đổi `HUB_RELEASE` trong `deploy/.env` sang thẻ mới rồi build ba image và chạy `hub_compose up -d --wait --wait-timeout 1200`. Giữ image cũ. Nếu kiểm tra sau cập nhật thất bại, phục hồi cấu hình và thẻ cũ, chạy `hub_compose up -d --no-build --wait --wait-timeout 1200`. Không xóa volume khi cập nhật.
- Mật khẩu MongoDB trong tệp khởi tạo chỉ được áp dụng khi tạo volume mới. Để đổi mật khẩu trên hệ thống đang chạy, đổi tài khoản trong MongoDB và cập nhật cấu hình tương ứng trong cùng đợt bảo trì.
- Kiến trúc hiện tại có một máy chủ và một MongoDB độc lập. Nên dùng replica set hoặc dịch vụ quản lý và thiết kế hàng đợi dựng video khi có yêu cầu dự phòng hoặc xử lý nhiều video song song.

### Sao lưu

Chọn thời điểm bảo trì, dừng ghi để có bản sao nhất quán. Ví dụ sau sao lưu danh mục, trạng thái và tài khoản. Cất thêm bản mã hóa của cấu hình tại nơi riêng. Kiểm tra phục hồi trên một máy tách biệt trước khi dựa vào bản sao lưu. Xem [hướng dẫn sao lưu bằng công cụ MongoDB](https://www.mongodb.com/docs/manual/tutorial/backup-and-restore-tools/).

```bash
umask 077
backup_dir="/srv/private/hub-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup_dir"
hub_compose stop proxy frontend backend rag-service
for database in hub_catalog hub_state; do
  hub_compose exec -T mongo sh -c 'mongodump --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "$1" --gzip --archive' sh "$database" > "$backup_dir/$database.gz" || break
done
hub_compose run --rm -T --no-deps --entrypoint tar frontend -czf - -C /accounts . > "$backup_dir/accounts.tar.gz"
hub_compose up -d --wait --wait-timeout 1200
```

Trên môi trường khôi phục, khởi tạo MongoDB trống bằng chính Compose, dùng `mongorestore --archive --gzip` với từng tệp và giải nén bản tài khoản vào volume `accounts` thông qua dịch vụ `account`. Đối chiếu số sản phẩm, kiểm tra đăng nhập và chạy lại `/api/ready`. Sao lưu ngoài VPS, giới hạn quyền đọc và kiểm tra định kỳ.

## Kiểm thử trước khi phát hành

Lệnh `npm run test:docker -- --models` còn thử nhập sản phẩm, khởi tạo SBERT và kiểm tra SlimSAM trên ảnh tổng hợp trong Linux. Nếu đã có hai mô hình trên máy phát triển, có thể trỏ `HUB_TEST_HF_CACHE` đến thư mục `hub` của Hugging Face để tái sử dụng. Có thể thêm `--skip-build` khi cả ba image `:qa` đã dựng từ đúng phiên bản nguồn. Chỉ dùng tài khoản và dữ liệu tạm của bộ thử.

Trên máy phát triển đã cài Node, Python và MongoDB cục bộ, chạy `npm test`, `npm --prefix frontend run build`, `npm run test:production`, `npm run test:load` và `npm run test:load -- --soak`. Các bài tải chỉ chạy trên localhost với dữ liệu tạm. `npm run test:docker` dựng cụm Docker độc lập, kiểm tra HTTPS bằng CA nội bộ, đăng nhập và các hợp đồng HTTP. Cụm thử dùng khóa giả, vector mẫu, bỏ qua tải mô hình và xóa riêng volume thử sau khi kết thúc. `npm run check:production` kiểm tra cấu hình chạy trực tiếp ngoài Docker. Với VPS Docker dùng `hub_compose config --quiet` và kiểm tra HTTPS như trên.
