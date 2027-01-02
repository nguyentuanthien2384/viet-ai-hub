<div align="center">
  <img src="./docs/assets/banner.svg" alt="Viet AI Hub — Nền tảng AI đa năng cho tiếng Việt" width="100%" />
</div>

<div align="center">

**Một nền tảng, nhiều công cụ AI:** Hội thoại streaming · RAG tiếng Việt có trích dẫn · Studio hình ảnh · Giọng nói · Video

[![Phiên bản](https://img.shields.io/badge/version-1.2.0-6366F1?style=flat-square)](./CHANGELOG.md)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)](./.github/workflows/ci.yml)
[![Bảo mật](https://img.shields.io/badge/security-policy-0F172A?style=flat-square&logo=shield&logoColor=white)](./SECURITY.md)
[![Bản quyền](https://img.shields.io/badge/license-proprietary-64748B?style=flat-square)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)](./frontend/README.md)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](./frontend/README.md)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.24.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](./backend/README.md)
[![Express](https://img.shields.io/badge/Express-5.3-000000?style=flat-square&logo=express&logoColor=white)](./backend/README.md)
[![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-3776AB?style=flat-square&logo=python&logoColor=white)](./rag-service/README.md)
[![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white)](./rag-service/README.md)
[![MongoDB](https://img.shields.io/badge/MongoDB-7.0-47A248?style=flat-square&logo=mongodb&logoColor=white)](./rag-service/README.md)
[![Docker Compose](https://img.shields.io/badge/Docker_Compose-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](./deploy/README.md)

[✨ Tính năng](#tinh-nang) · [🏗 Kiến trúc](#kien-truc) · [🚀 Bắt đầu nhanh](#bat-dau-nhanh) · [⚙️ Cấu hình](#cau-hinh) · [🧪 Kiểm thử](#kiem-thu) · [📦 Triển khai](#trien-khai) · [📚 Tài liệu](#tai-lieu)

</div>

---

## Tổng quan

**Viet AI Hub** là nền tảng monorepo gồm giao diện web hiện đại (**Next.js 15 / React 19**) và hai dịch vụ AI chạy phía máy chủ: **Express API** cho hội thoại, hình ảnh, TTS/STT và **Flask RAG Service** cho tri thức tiếng Việt – Anh, phân vùng ảnh SlimSAM và dựng video.

Hệ thống được thiết kế cho sử dụng thực tế trong tổ chức: đăng nhập và phân quyền, lịch sử và thư viện riêng theo tài khoản, phản hồi streaming, quản lý kho tri thức, hạn mức và chi phí, quan sát vận hành, sao lưu – phục hồi, CI và quy trình phát hành có rollback.

- **Trải nghiệm liền mạch:** giao diện Việt/Anh, sáng/tối, responsive; 12 công cụ AI dùng chung một luồng hội thoại, lịch sử, mẫu prompt và xuất tệp.
- **Tri thức có kiểm soát:** RAG trên catalog sản phẩm và kho tài liệu PDF/DOCX/CSV/JSON, hiển thị trích dẫn nguồn, phân quyền theo phòng ban/dự án, thu hồi quyền tức thời.
- **Studio đầy đủ:** tạo/biến thể/phóng to/xóa nền ảnh, phân vùng bằng SlimSAM, TTS/STT có phân biệt người nói, dựng video storyboard có phụ đề và chỉnh sửa từng cảnh.
- **Sẵn sàng production:** xác thực NextAuth + tài khoản scrypt, allowlist OAuth, rate limit, ngân sách theo tài khoản, retry/circuit breaker, SSE, log có request ID, Sentry tùy chọn.
- **Vận hành chủ động:** Docker Compose + Caddy TLS, health/readiness, migration MongoDB, backup Restic, staging/rollback, hỗ trợ CUDA tùy chọn cho RAG.
- **Chất lượng được kiểm chứng:** kiểm thử Node, pytest, Vitest/RTL/axe, Playwright E2E, ảnh giao diện, tải, Docker, staging và quét bí mật trong CI.

> [!IMPORTANT]
> Mọi khóa API (`GWAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_TOKEN`, `GEMINI_KEY`, `OPEN_AI_KEY`) chỉ được cấp cho **dịch vụ máy chủ**. Trình duyệt gọi Route Handler có xác thực của Next.js; tuyệt đối không đưa khóa vào biến `NEXT_PUBLIC_*`.

---

<a id="kien-truc"></a>

## 🏗 Kiến trúc hệ thống

```mermaid
flowchart LR
    Browser["Trình duyệt"] --> Edge["Caddy · HTTPS"]
    Edge --> Next["Next.js 15<br/>Giao diện · NextAuth · API proxy"]
    Next -->|"/api/backend/* · SSE"| API["Express API<br/>Chat · Ảnh · TTS · STT"]
    Next -->|"/api/rag/* · SSE"| RAG["Flask RAG<br/>Tri thức · SlimSAM · Video"]
    API --> AI["OpenAI · Gemini · Claude · UniversalAI"]
    RAG --> AI
    RAG --> Local["SBERT · SlimSAM · FFmpeg"]
    Next --> AuthDB[("MongoDB auth<br/>Tài khoản · Hội thoại · Thư viện")]
    API --> StateDB[("MongoDB state<br/>Phiên · Hạn mức · Ngân sách")]
    RAG --> CatalogDB[("MongoDB catalog<br/>Sản phẩm · Tri thức")]
```

| Thành phần | Công nghệ | Cổng mặc định | Vai trò |
| :--- | :--- | :---: | :--- |
| **Frontend** | Next.js 15, React 19, TypeScript, Tailwind CSS | `3000` | Giao diện, NextAuth, proxy xác thực, quản lý lịch sử/thư viện/hạn mức |
| **Backend** | Node.js ≥ 22.24.0, Express 5.3 | `5001` | Chat streaming, tạo/sửa ảnh, TTS, STT, Smart HR, resilience |
| **RAG Service** | Python 3.11/3.12, Flask 3 | `5002` | Semantic router, RAG catalog/tài liệu, SlimSAM, dựng video |
| **MongoDB** | MongoDB 7 / Atlas | `27017` | Dữ liệu catalog, trạng thái phiên/hạn mức, tài khoản, hội thoại, GridFS |
| **Caddy** | Caddy 2 (Docker) | `80`, `443` | Reverse proxy, tự động HTTPS, chỉ thành phần duy nhất công khai ra ngoài |

```text
viet-ai-hub/
├── frontend/       # Next.js App Router đa ngôn ngữ, UI AI, NextAuth, thư viện, Vitest/Playwright
├── backend/        # Express API, Zod schema, OpenAPI, resilience, observability, tests
├── rag-service/    # Flask RAG, embeddings, knowledge bases, SlimSAM, storyboard, pytest
├── scripts/        # Setup an toàn, DPAPI vault, preflight, release, quét bí mật, test runners
├── deploy/         # Docker Compose, Caddy, backup/restore, migration, staging, báo cáo
├── docs/           # Hướng dẫn P1/P2, tài liệu QA/tải, tài nguyên README
├── .github/        # CI, quét bí mật, kiểm tra dependency, Dependabot
└── package.json    # Script điều phối monorepo
```

---

<a id="tinh-nang"></a>

## ✨ Tính năng

### 💬 Hội thoại & tri thức

| Công cụ | Đường dẫn | Điểm nổi bật |
| :--- | :--- | :--- |
| **AI Chat Bot** | `/ai/chat/chat-bot` | Trò chuyện đa lượt, streaming SSE, lịch sử theo tài khoản, ghim/đổi tên, xuất Markdown/PDF, mẫu prompt |
| **Trợ lý tri thức RAG** | `/ai/chat/rag-chat-bot` | Hỏi đáp Việt – Anh trên catalog và kho tài liệu (PDF, DOCX, CSV, JSON), trích dẫn nguồn, phân quyền phòng ban/dự án, đánh giá câu trả lời |
| **Trợ lý lập trình** | `/ai/chat/code` | Sinh/giải thích/review mã, tô màu cú pháp, đính kèm tệp và so sánh diff |
| **Hội thoại đa phiên** | `/ai/chat/lang-chain-chat` | Nhiều phiên độc lập với ngữ cảnh riêng, streaming và lưu lịch sử |
| **Smart HR — JD Generator** | `/ai/chat/smart-hr` | Soạn nhiều phương án JD, chỉnh sửa từng bản, xuất DOCX/PDF, lưu thành mẫu JD |

### 🖼 Hình ảnh & thị giác

| Công cụ | Đường dẫn | Điểm nổi bật |
| :--- | :--- | :--- |
| **AI Photo Studio** | `/ai/chat/photo` | Tạo ảnh 3 kích thước (1–4 ảnh/lượt), biến thể, phóng 2×, xóa nền, lưu thư viện cá nhân |
| **Sketch to Image** | `/ai/chat/sketch-to-image` | Vẽ phác thảo trên canvas và chuyển thành ảnh hoàn chỉnh |
| **Object Replacement** | `/ai/chat/replace-object` | Tải ảnh, tô mask vùng cần sửa và thay vật thể theo mô tả |
| **SAM Image Editor** | `/ai/chat/segment-inpaint` | Phân vùng vật thể bằng SlimSAM trên máy chủ, tải mask hoặc sửa vùng chọn bằng AI |

### 🎙 Giọng nói & video

| Công cụ | Đường dẫn | Điểm nổi bật |
| :--- | :--- | :--- |
| **Text to Speech (TTS)** | `/ai/chat/text-to-speech` | 3 lựa chọn giọng, đổi tốc độ, nghe trực tiếp, tải MP3, lưu thư viện |
| **Speech to Text (STT)** | `/ai/chat/speech-recognition` | Ghi âm hoặc tải tệp ≤ 5 MB, phân biệt người nói, mốc thời gian, xuất SRT |
| **AI Video Studio** | `/ai/chat/video` | Storyboard (Claude + Gemini TTS + GPT Image + FFmpeg) hoặc Gemini Omni; chỉnh cảnh, phụ đề, nhạc nền, xuất MP4/SRT |

### 👤 Tài khoản & quản trị

| Màn hình | Đường dẫn | Chức năng |
| :--- | :--- | :--- |
| **Bảng điều khiển** | `/ai/dashboard` | Truy cập nhanh công cụ, thư viện, sử dụng và chi phí ước tính |
| **Tài khoản & quản trị** | `/account` | Đổi mật khẩu, quản lý phiên; admin khóa/mở khóa, đặt lại mật khẩu, thu hồi phiên, xem metrics |
| **Quản lý tri thức** | `/ai/chat/rag-chat-bot` | Tải tài liệu, phiên bản, lập lại chỉ mục, nhóm quyền, phản hồi & đánh giá (admin) |
| **Đăng nhập** | `/login` | Tài khoản local (scrypt) hoặc OAuth GitHub/Google có allowlist chính xác |

### Điểm nhấn kỹ thuật

| Khía cạnh | Nổi bật |
| :--- | :--- |
| **Trải nghiệm** | UI Việt/Anh, dark/light, responsive, streaming có nút dừng, lịch sử/thư viện đồng bộ giữa thiết bị, xuất Markdown/PDF/DOCX/SRT/MP4 |
| **An toàn** | Service token timing-safe, phiên NextAuth JWT + kiểm tra phiên bản, khóa đăng nhập sai, allowlist OAuth, CSP nonce, kiểm tra định dạng tệp, audit log |
| **Tin cậy** | Retry/backoff, circuit breaker, fallback provider tùy chọn, cache phản hồi, Zod schema + OpenAPI sinh client TypeScript |
| **Kiểm soát chi phí** | Rate limit theo user, hạn mức ngày/tháng, ngân sách USD giữ chỗ nguyên tử trong MongoDB, báo cáo chi phí ước tính |
| **Vận hành** | Health/readiness, `X-Request-ID`, log JSON, metrics admin, Sentry tùy chọn, backup Restic, migration, staging/rollback, GPU tùy chọn |

---

<a id="bat-dau-nhanh"></a>

## 🚀 Bắt đầu nhanh

### Yêu cầu

| Công cụ | Phiên bản | Ghi chú |
| :--- | :--- | :--- |
| **Node.js & npm** | Node.js `>=22.24.0` (khuyến nghị 24) | Bắt buộc cho frontend, backend và script |
| **Python** | `3.11` hoặc `3.12` | Tạo môi trường ảo `.venv` trong `rag-service` |
| **MongoDB** | 7.0 hoặc Atlas | Cần cho lịch sử, thư viện, phân quyền, hạn mức và RAG đầy đủ |
| **Tài khoản AI** | UniversalAI, Anthropic, OpenAI hoặc Gemini | Chọn theo công cụ và chính sách dữ liệu |

### Cài đặt và tạo cấu hình

Chạy tại thư mục gốc dự án trên **Windows PowerShell**:

```powershell
# 1) Cài đặt dependencies
npm --prefix backend ci
npm --prefix frontend ci

# 2) Tạo tệp cấu hình từ mẫu (không ghi đè tệp đã có)
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path rag-service/.env)) { Copy-Item rag-service/.env.example rag-service/.env }

# 3) Cài môi trường Python cho RAG
Set-Location rag-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location ..

# 4) Tạo khóa nội bộ và tài khoản đầu tiên
npm run setup:auth
npm run user:add -- tenban
```

<details>
<summary><b>🍎 macOS / Linux</b></summary>

```bash
npm --prefix backend ci
npm --prefix frontend ci

cp -n frontend/.env.example frontend/.env.local
cp -n backend/.env.example backend/.env
cp -n rag-service/.env.example rag-service/.env

python3.11 -m venv rag-service/.venv
rag-service/.venv/bin/python -m pip install -r rag-service/requirements.txt

npm run setup:auth
npm run user:add -- tenban
```

</details>

`setup:auth` tạo `HUB_SERVICE_TOKEN` đồng nhất cho ba dịch vụ và `NEXTAUTH_SECRET`; `user:add` in mật khẩu ngẫu nhiên **một lần**, lưu bản băm tại `~/.viet-ai-hub/users` (hoặc `HUB_USERS_DIR`). Không có tài khoản mặc định.

### Cấu hình nhà cung cấp AI

Chọn cách phù hợp; các lệnh dưới đây chạy từ thư mục gốc:

| Cách | Lệnh | Kết quả |
| :--- | :--- | :--- |
| **UniversalAI Gateway** | `npm run setup:gwai` | Claude cho chat/RAG, GPT Image cho ảnh, storyboard video; lưu khóa mã hóa DPAPI trên Windows |
| **Anthropic trực tiếp** | `npm run setup:claude` | Chat/RAG dùng Claude; TTS/STT dùng Gemini; ảnh dùng OpenAI; video dùng Gemini |
| **OpenAI & Gemini** | `npm run setup:ai` | Nhập khóa ẩn và cấu hình provider mặc định |
| **MongoDB cục bộ** | `npm run setup:mongo` | Trỏ dữ liệu/state/auth về MongoDB tại `127.0.0.1:27017` cho môi trường phát triển |

- Kiểm tra nhanh: `npm run check:gwai` hoặc `npm run check:claude`. Các lệnh `setup:*`, `check:*`, `test:live` và provider thật **có thể phát sinh phí API**.
- Đặt `HUB_AUTH_MONGODB_URI` trong `frontend/.env.local` để bật đầy đủ lịch sử, thư viện, đổi mật khẩu và quản trị; thiếu biến này ở chế độ demo, dữ liệu chỉ tồn tại tạm trong tiến trình.
- Chi tiết OAuth, khóa trực tiếp Anthropic, workspace Anthropic, video và MongoDB Atlas: xem [Cấu hình](#cau-hinh), [docs/P2.md](./docs/P2.md) và [deploy/OPERATIONS.md](./deploy/OPERATIONS.md).

<details>
<summary><b>🔐 Chi tiết khóa, DPAPI và video</b></summary>

- **UniversalAI Gateway:** `setup:gwai` ưu tiên biến `GWAI_API_KEY` có sẵn; nếu nhập ẩn trên Windows, khóa được mã hóa bằng DPAPI tại `%LOCALAPPDATA%\VietAIHub\gwai.dpapi` và không ghi vào `.env`. Có thể nhập khóa từ tệp Word chỉ chứa khóa bằng `npm run setup:gwai -- --from-docx "<đường-dẫn>"` hoặc thay bản lưu mã hóa bằng `npm run setup:gwai -- --prompt`. Đổi model (ví dụ `GWAI_MODEL=claude-sonnet-4-6`) ở cả `backend/.env` và `rag-service/.env`, sau đó kiểm tra lại bằng `npm run check:gwai`.
- **Anthropic trực tiếp:** với khóa cấp cho tổ chức, đặt `ANTHROPIC_WORKSPACE_ID` cho cả hai dịch vụ. `setup:claude` gửi một yêu cầu ngắn cho mỗi model, chỉ đổi cấu hình sau khi thấy `PASS Claude Messages API` và lưu khóa DPAPI tại `%LOCALAPPDATA%\VietAIHub\anthropic.dpapi`. Biến môi trường luôn được ưu tiên nếu có cả hai; đổi model bằng `ANTHROPIC_MODEL`.
- **Video:** `VIDEO_PROVIDER=storyboard` (mặc định của `setup:gwai`) cần `GWAI_API_KEY`, `GEMINI_KEY` cho TTS và FFmpeg từ gói `imageio-ffmpeg` (có thể trỏ `IMAGEIO_FFMPEG_EXE` tới bản có H.264/AAC). Chế độ `VIDEO_PROVIDER=gemini` dùng Gemini Omni và cần hạn mức riêng. Thử nhanh sau khi build bằng `npm run test:live -- --only=video`; đặt `HUB_LIVE_VIDEO_DIR` để lưu MP4/WebVTT mẫu.

</details>

### Khởi chạy

```powershell
npm run dev
```

| Dịch vụ | Địa chỉ cục bộ | Kiểm tra |
| :--- | :--- | :--- |
| **Web Frontend** | `http://localhost:3000` (đăng nhập tại `/login`) | `http://localhost:3000/api/ready` |
| **AI Backend** | `http://127.0.0.1:5001` | `http://127.0.0.1:5001/health` |
| **RAG Service** | `http://127.0.0.1:5002` | `http://127.0.0.1:5002/health` |

<details>
<summary><b>🔧 Chạy riêng từng dịch vụ</b></summary>

- **Frontend:** `npm --prefix frontend run dev`
- **Backend:** `npm --prefix backend run dev`
- **RAG:** `Set-Location rag-service; .\.venv\Scripts\python.exe serve.py`

</details>

> [!TIP]
> Cần dữ liệu mẫu cho RAG? Chạy `rag-service\.venv\Scripts\python.exe rag-service/seed_products.py --yes` (local) hoặc `import_catalog.py` (Docker), rồi tạo vector index theo hướng dẫn trong [rag-service/README.md](./rag-service/README.md).

---

<a id="cau-hinh"></a>

## ⚙️ Cấu hình

Ba tệp cấu hình chính (đều nằm trong `.gitignore`):

| Tệp | Biến quan trọng | Mô tả |
| :--- | :--- | :--- |
| `frontend/.env.local` | `BACKEND_URL`, `RAG_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `HUB_SERVICE_TOKEN`, `HUB_AUTH_MONGODB_URI` | URL nội bộ, xác thực, kho dữ liệu tài khoản/hội thoại/thư viện |
| `backend/.env` | `OPENAI_TOKEN`, `GEMINI_KEY`, `ANTHROPIC_API_KEY`, `GWAI_API_KEY`, `CHAT_PROVIDER`, `IMAGE_PROVIDER`, `TTS_PROVIDER`, `STT_PROVIDER`, `HUB_STATE_MONGODB_URI` | Provider cho chat/ảnh/âm thanh, state dùng chung, resilience |
| `rag-service/.env` | `MONGODB_URI`, `DB_NAME`, `DB_COLLECTION`, `RAG_PROVIDER`, `RAG_ROUTER`, `VIDEO_PROVIDER`, `EMBEDDING_MODEL` | Catalog, kho tri thức, router, video, model nhúng |

### Nhóm cấu hình tiêu biểu

| Nhóm | Biến tiêu biểu | Ghi chú |
| :--- | :--- | :--- |
| **Xác thực & quyền** | `HUB_ADMIN_USERS`, `OAUTH_ALLOWED_EMAILS`, `OAUTH_ALLOWED_DOMAINS`, `HUB_USERS_DIR` | OAuth tắt nếu thiếu allowlist hợp lệ; không có tài khoản admin mặc định |
| **Hạn mức & ngân sách** | `AI_REQUESTS_PER_MINUTE`, `HUB_DAILY_LIMIT`, `HUB_MONTHLY_LIMIT`, `HUB_MONTHLY_BUDGET_USD`, `HUB_REQUEST_CAPS_USD`, `HUB_PRICES_USD` | Hạn mức theo UTC; ngân sách giữ chỗ nguyên tử trong MongoDB |
| **Độ bền provider** | `CHAT_TIMEOUT_MS`, `CHAT_RETRIES`, `CHAT_FALLBACK_PROVIDER`, `CHAT_BREAKER_FAILURES`, `CHAT_BREAKER_MS`, `CHAT_CACHE_SECONDS` | Chỉ áp dụng cho văn bản; không tự retry tác vụ tính phí khác |
| **Hiệu năng RAG** | `RAG_DEVICE`, `RAG_THREADS`, `RAG_EMBEDDING_WORKERS`, `RAG_EMBEDDING_QUEUE`, `RAG_SAM_WORKERS`, `RAG_JOB_TIMEOUT_SECONDS`, `HUB_WARM_MODELS` | Hàng đợi riêng cho embedding/SlimSAM; `cuda` khi có GPU |
| **Giám sát** | `HUB_SENTRY_DSN` | Tùy chọn; chỉ nhận HTTPS DSN của Sentry/GlitchTip |

Xem đầy đủ từng biến tại [frontend/.env.example](./frontend/.env.example), [backend/.env.example](./backend/.env.example), [rag-service/.env.example](./rag-service/.env.example) và [docs/P2.md](./docs/P2.md).

---

<a id="kiem-thu"></a>

## 🧪 Kiểm thử

```powershell
# Từ thư mục gốc: hợp đồng API, script, Express, Vitest và RAG/FFmpeg
npm test

# Chất lượng frontend
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run build

# Trình duyệt (cài Chromium một lần)
npm --prefix frontend exec -- playwright-core install chromium
npm run test:visual
npm run test:e2e
```

| Bộ kiểm thử | Phạm vi |
| :--- | :--- |
| `npm run test:frontend` | Vitest + React Testing Library + axe (jsdom), hook và ngân sách |
| `npm run test:visual` | CSP, axe và so sánh ảnh đăng nhập desktop/mobile sau khi build |
| `npm run test:e2e` | Standalone + dịch vụ giả lập: đăng nhập, giao diện, công cụ AI |
| `npm run test:claude:mock` / `npm run test:gwai:mock` | Kiểm tra giao diện với phản hồi Claude/GWAI giả lập, không gọi API thật |
| `npm run test:p1` | Chromium + MongoDB cục bộ: thư viện, ACL, chi phí, tranh chấp hạn mức |
| `npm run test:docker -- --release` | Build 3 image, kiểm tra Compose, HTTPS, tài khoản, hợp đồng HTTP (thêm `--recovery` để thử backup/restore) |
| `npm run test:staging` | Nâng cấp staging, phục hồi khi health check lỗi, rollback |
| `npm run test:gpu` / `npm run build:gpu` | Kiểm tra CUDA, retrieval, cache và SlimSAM trên image GPU |
| `npm run test:migrations` | Chạy migration hai lần trên database tạm |
| `npm run test:secrets` | Gitleaks quét lịch sử Git và nội dung thay đổi |
| `npm run api:check` / `npm run release:check` | Đối chiếu OpenAPI/client sinh tự động và metadata phiên bản |
| `npm run test:integration` | Kiểm tra site đang chạy (có thể dùng `test:local`, `test:live`, `test:load`) |
| `rag-service\.venv\Scripts\python.exe rag-service/evaluate.py` | Golden set truy xuất Việt – Anh (`--answers` kiểm tra câu trả lời/trích dẫn, có phí API) |

[CI](./.github/workflows/ci.yml) kiểm tra frontend, backend và các script trên Node.js `22.24.0`, `24` và `26`. Quy trình chạy trên mỗi pull request, lần push lên `master` và tag `v*.*.*`. Ngoài lint, kiểm tra kiểu, kiểm thử và build, CI còn so sánh ảnh giao diện, đánh giá RAG, quét bí mật và kiểm tra Docker, staging và rollback.

---

<a id="trien-khai"></a>

## 📦 Triển khai production

Khuyến nghị dùng **Docker Compose + Caddy** trên VPS Linux x86-64. Chỉ Caddy công bố cổng `80/443`; frontend, backend, RAG và MongoDB nằm trong mạng nội bộ. Cấu hình khởi đầu đề xuất: 4 vCPU, 8 GiB RAM, 30 GiB đĩa trống; đo lại theo lưu lượng thực tế.

1. Trỏ DNS tên miền về VPS và cài Docker Engine + Docker Compose v2.
2. Làm theo [deploy/README.md](./deploy/README.md): tạo `deploy/.env` bằng `deploy/prepare.mjs`, build image, tạo tài khoản, nạp catalog bằng `import_catalog.py` rồi khởi động:
   ```bash
   docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --wait --wait-timeout 1200
   ```
3. Kiểm tra `https://<tên-miền>/api/ready`, đăng nhập và thử một yêu cầu thật cho từng công cụ trước khi mở rộng truy cập.

| Nhu cầu | Lệnh / tài liệu |
| :--- | :--- |
| **Phát hành phiên bản** | `npm run release:check` → `npm run release:tag` → `npm run release:apply -- production v1.2.0` |
| **Rollback** | `npm run release:rollback -- production v1.1.0` (không xóa volume/dữ liệu) |
| **Migration MongoDB** | `npm run db:migrate -- production` |
| **Sao lưu / phục hồi** | `node deploy/recovery.mjs backup` · `node deploy/recovery.mjs restore <SNAPSHOT_ID>`; timer systemd và Restic trong `deploy/` |
| **GPU tùy chọn** | `RAG_DEVICE=cuda`, thêm `-f deploy/compose.gpu.yaml`, build bằng `npm run build:gpu` |
| **Giám sát** | `/api/ready`, `/api/account/metrics` (admin), log JSON + `X-Request-ID`, `HUB_SENTRY_DSN` tùy chọn |

> [!CAUTION]
> Trước khi mở công khai, dùng HTTPS, giới hạn ngân sách tại từng nhà cung cấp AI, bảo vệ MongoDB và các API nội bộ, thực hiện backup ngoài VPS định kỳ. Chi phí hiển thị là ước tính, không thay thế hóa đơn nhà cung cấp. Quy trình nâng cấp, khôi phục và xử lý sự cố: [deploy/OPERATIONS.md](./deploy/OPERATIONS.md).

---

<a id="tai-lieu"></a>

## 📚 Tài liệu

| Tài liệu | Nội dung |
| :--- | :--- |
| [docs/P1.md](./docs/P1.md) | Hội thoại, SSE, biểu mẫu/tệp, kho tri thức & phân quyền, studio, thư viện, sử dụng/chi phí |
| [docs/P2.md](./docs/P2.md) | Kiểm thử, OpenAPI, provider & ngân sách, hiệu năng RAG, GPU, staging, migration, rollback |
| [deploy/README.md](./deploy/README.md) | Triển khai VPS Linux, Docker Compose, Caddy, nạp dữ liệu, vận hành |
| [deploy/OPERATIONS.md](./deploy/OPERATIONS.md) | Tài khoản & quyền, OAuth, giám sát, backup Restic, khôi phục, CI |
| [deploy/LOAD-REPORT.md](./deploy/LOAD-REPORT.md) · [deploy/reports/2027-01-01-p2.md](./deploy/reports/2027-01-01-p2.md) | Báo cáo kiểm thử tải, Docker, GPU và phục hồi |
| [frontend/README.md](./frontend/README.md) | Kiến trúc giao diện, route, theme, i18n và lệnh phát triển |
| [backend/README.md](./backend/README.md) | REST API, cấu hình provider, xử lý lỗi và kiểm thử |
| [rag-service/README.md](./rag-service/README.md) | Semantic Router, reflection, vector index, RAG và media |
| [backend/openapi.json](./backend/openapi.json) | Đặc tả OpenAPI 3.1 cho các API Express |
| [SECURITY.md](./SECURITY.md) | Báo cáo lỗ hổng, quản lý và xoay vòng khóa |
| [CHANGELOG.md](./CHANGELOG.md) · [LICENSE](./LICENSE) | Lịch sử phát hành và điều khoản bản quyền |

---

<div align="center">
  <sub>Viet AI Hub v1.2.0 · Xây dựng cho tiếng Việt, sẵn sàng cho production.</sub>
  <br/><br/>
  <sub>Bản quyền thuộc về các chủ sở hữu tương ứng. Xem <a href="./LICENSE">LICENSE</a> để biết điều kiện sử dụng.</sub>
</div>
