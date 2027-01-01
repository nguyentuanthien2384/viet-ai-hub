<div align="center">

# 🇻🇳 Viet AI Hub

[Triển khai Docker trên VPS Linux](./deploy/README.md) · [Cấu hình Docker](./deploy/compose.yaml) · [Báo cáo kiểm thử tải](./deploy/LOAD-REPORT.md)

**Nền tảng Monorepo tích hợp đa ứng dụng AI: Trợ lý Hội thoại, Truy xuất Tri thức Tiếng Việt (RAG), Xử lý Hình ảnh & Giọng nói**

[![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)](./frontend/README.md)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=black)](./frontend/README.md)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=nodedotjs&logoColor=white)](./backend/README.md)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](./backend/README.md)
[![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-3776AB?style=flat-square&logo=python&logoColor=white)](./rag-service/README.md)
[![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white)](./rag-service/README.md)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-Vector_Search-47A248?style=flat-square&logo=mongodb&logoColor=white)](./rag-service/README.md)

[Kiến trúc](#-kiến-trúc-hệ-thống) •
[Tính năng](#-tính-năng-chính) •
[Cài đặt nhanh](#-cài-đặt-nhanh) •
[Cấu hình](#-cấu-hình-môi-trường) •
[Khởi chạy](#-khởi-chạy--kiểm-tra) •
[Tài liệu thành phần](#-tài-liệu-chi-tiết-từng-dịch-vụ)

</div>

---

## 🌟 Tổng quan

**Viet AI Hub** là hệ thống monorepo kết hợp giao diện Web hiện đại (**Next.js 15 / React 19**) với hai dịch vụ AI chuyên biệt ở tầng máy chủ:
1. **AI API Backend (`Express`)** — Cung cấp các năng lực hội thoại đa lượt, tạo/biến thể hình ảnh, chuyển văn bản thành giọng nói (TTS) và nhận diện giọng nói (STT).
2. **Vietnamese RAG Service (`Flask`)** — Tư vấn tiếng Việt dùng `vietnamese-sbert`, MongoDB cục bộ hoặc Atlas Vector Search và Claude hoặc Gemini.

> [!IMPORTANT]
> Chỉ cấp `GWAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_TOKEN`, `GEMINI_KEY` và `OPEN_AI_KEY` cho các dịch vụ máy chủ. Trình duyệt gọi các Route Handler có xác thực của Next.js. Không đưa khóa vào `NEXT_PUBLIC_*`.

---

## 🏗 Kiến trúc hệ thống

```mermaid
flowchart LR
    Browser["🌐 Trình duyệt"]

    subgraph Frontend["Frontend (Next.js :3000)"]
        UI["Giao diện React 19 + Tailwind"]
        Proxy["Next.js Route Handler + NextAuth"]
    end

    subgraph Backend["AI Backend (Express :5001)"]
        ExpressAPI["REST Controllers /ai-demos/*"]
    end

    subgraph RAGService["RAG Service (Flask :5002)"]
        Router["Semantic Router"]
        Reflect["Query Reflection"]
        Retriever["Vector Retriever"]
    end

    OpenAI["☁️ OpenAI API"]
    Gemini["✨ Google Gemini API"]
    Claude["Anthropic Claude API"]
    Atlas[("🍃 MongoDB cục bộ hoặc Atlas")]

    Browser --> UI
    UI --> Proxy
    Proxy -->|"/api/backend/*"| ExpressAPI
    Proxy -->|"/api/rag/*"| Router
    ExpressAPI --> OpenAI
    ExpressAPI --> Gemini
    ExpressAPI --> Claude
    Router -->|"Chitchat"| Gemini
    Router -->|"Chitchat"| Claude
    Router -->|"Tra cứu sản phẩm"| Reflect
    Reflect --> Retriever
    Retriever <--> Atlas
    Retriever --> Gemini
    Retriever --> Claude
```

### Cấu trúc thư mục

```text
viet-ai-hub/
├── frontend/          # Giao diện Next.js 15, React 19, TypeScript, Tailwind CSS, i18n
├── backend/           # Dịch vụ Express cung cấp API Chat, Image, TTS & Speech-to-Text
├── rag-service/       # Dịch vụ Flask RAG tiếng Việt (Semantic Router + Reflection + Atlas)
├── scripts/           # Công cụ chạy đồng thời cả 3 dịch vụ (dev.mjs) và script kiểm thử
├── docs/              # Đặc tả hợp đồng tích hợp API (INTEGRATION.md)
└── package.json       # Scripts điều phối cấp monorepo
```

---

## ✨ Tính năng chính

| Nhóm tính năng | Đường dẫn UI | Dịch vụ xử lý | Trạng thái |
| :--- | :--- | :--- | :---: |
| **AI Chat Bot** | `/ai/chat/chat-bot` | `backend` (`/ai-demos/chat`) | Đã tích hợp |
| **Chatbot RAG Tiếng Việt** | `/ai/chat/rag-chat-bot` | `rag-service` (`/api/search`) | Đã tích hợp |
| **Tạo & Biến thể Ảnh AI** | `/ai/chat/photo` | `backend` (`/ai-demos/generate-image*`) | Đã tích hợp |
| **Text to Speech (TTS)** | `/ai/chat/text-to-speech` | `backend` (`/ai-demos/audio`) | Đã tích hợp |
| **Speech Recognition (STT)** | `/ai/chat/speech-recognition` | `backend` (`/ai-demos/speech-to-text`) | Đã tích hợp |
| **Trợ lý lập trình** | `/ai/chat/code` | `/ai-demos/chat` | Đã tích hợp |
| **Hội thoại đa phiên** | `/ai/chat/lang-chain-chat` | `/ai-demos/lang-chain-chat` | Đã tích hợp |
| **Smart HR** | `/ai/chat/smart-hr` | `/ai-demos/generate-jd` | Đã tích hợp |
| **Phác thảo và thay vật thể** | `/ai/chat/sketch-to-image`, `/ai/chat/replace-object` | `/ai-demos/sketch-to-image`, `/ai-demos/replace-object` | Đã tích hợp |
| **Phân vùng ảnh** | `/ai/chat/segment-inpaint` | `/api/rag/segment-data` dùng SlimSAM, sửa vùng chọn qua UniversalAI hoặc OpenAI | Đã tích hợp |
| **Video** | `/ai/chat/video` | `/api/rag/video` dựng phim từ ba ảnh và lời đọc hoặc dùng Gemini Omni | Theo `VIDEO_PROVIDER` |

Các công cụ đã tích hợp yêu cầu đăng nhập và cấu hình nhà cung cấp. Trạng thái “Đã cấu hình” chỉ xác nhận có biến môi trường. Kiểm tra quyền dùng model và dữ liệu Atlas riêng khi triển khai.

---

## 🚀 Cài đặt nhanh

### Yêu cầu hệ thống

| Công cụ | Phiên bản khuyến nghị | Ghi chú |
| :--- | :--- | :--- |
| **Node.js & npm** | `>= 22.x` | Bắt buộc cho `backend` và `frontend` |
| **Python** | `3.11` hoặc `3.12` | Dùng tạo môi trường ảo `.venv` trong `rag-service` |
| **Tài khoản dịch vụ** | Anthropic, OpenAI, Google Gemini, MongoDB cục bộ hoặc Atlas | Chọn theo công cụ và nơi lưu dữ liệu |

### Bước 1 — Cài đặt thư viện (Windows PowerShell)

Từ thư mục gốc `viet-ai-hub`:

```powershell
# 1. Cài đặt dependencies cho backend và frontend
npm --prefix backend ci
Set-Location frontend; npm ci; Set-Location ..

# 2. Chỉ tạo các tệp chưa tồn tại
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path rag-service/.env)) { Copy-Item rag-service/.env.example rag-service/.env }

# 3. Khởi tạo môi trường ảo Python 3.11 và cài đặt thư viện cho RAG Service
Set-Location rag-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location ..
```

<details>
<summary><b>🐧 Hướng dẫn cài đặt trên macOS / Linux</b></summary>

```bash
npm --prefix backend ci
(cd frontend && npm ci)

cp -n frontend/.env.example frontend/.env.local
cp -n backend/.env.example backend/.env
cp -n rag-service/.env.example rag-service/.env

cd rag-service
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cd ..
```

</details>

---

### Tạo khóa nội bộ và tài khoản

Chạy tại thư mục gốc trước khi khởi động ba dịch vụ. Thay `tenban` bằng tên đăng nhập riêng.

```powershell
npm run setup:auth
npm run user:add -- tenban
```

Lệnh đầu bổ sung `HUB_SERVICE_TOKEN` đồng nhất vào ba tệp môi trường và tạo `NEXTAUTH_SECRET` nếu còn thiếu. Lệnh thứ hai tạo tài khoản, in mật khẩu ngẫu nhiên một lần và lưu bản băm tại `~/.viet-ai-hub/users`. Lưu mật khẩu trong trình quản lý mật khẩu. Lệnh sẽ từ chối ghi đè tài khoản đã có. Để sử dụng thư mục khác, đặt `HUB_USERS_DIR` bằng đường dẫn tuyệt đối, ngoài thư mục public, cho cả lệnh tạo tài khoản lẫn Next.js.

Mở `/login` để đăng nhập. Không có tài khoản mặc định. Chỉ bật Google hoặc GitHub nếu muốn cho phép người dùng của nhà cung cấp đó đăng nhập. Đặt `NEXTAUTH_URL` theo địa chỉ frontend thực tế và bảo vệ khóa phía máy chủ.

## ⚙️ Cấu hình môi trường

### Claude qua UniversalAI Gateway

Với khóa do UniversalAI cấp, mở PowerShell tại thư mục gốc và chạy

```powershell
npm run setup:gwai
```

Nếu vault cung cấp `GWAI_API_KEY` cho PowerShell, lệnh dùng biến đó. Nếu chưa có biến trên Windows, dán riêng giá trị khóa vào dòng nhập ẩn. Cách nhập ẩn lưu khóa đã mã hóa bằng Windows DPAPI tại `%LOCALAPPDATA%\VietAIHub\gwai.dpapi` cho tài khoản Windows hiện tại. Khóa cấp qua biến môi trường cần có ở mỗi lần chạy. Lệnh không đọc cấu hình cá nhân của OpenClaw.

Trên Windows, nếu đã có tệp Word chỉ chứa một khóa UniversalAI dạng `sk-ant-…`, có thể dùng `npm run setup:gwai -- --from-docx "D:\thu-muc-rieng\key.docx"`. Thay đường dẫn bằng vị trí tệp của bạn. Chương trình xác thực qua gateway trước khi thay khóa lưu bằng Windows DPAPI. Tệp Word gốc vẫn chứa khóa ở dạng đọc được, nên giữ tệp ngoài dự án và hạn chế quyền truy cập.

Khi xuất hiện `PASS UniversalAI Claude Messages API`, chương trình đặt `CHAT_PROVIDER=gwai`, `RAG_PROVIDER=gwai`, `IMAGE_PROVIDER=gwai`, `RAG_ROUTER=local` và `VIDEO_PROVIDER=storyboard`. Khởi động lại bằng `npm run dev` tại thư mục gốc. Cả chat và ảnh đều dùng `GWAI_API_KEY`. Phiên âm và đọc văn bản dùng Gemini.

| Công cụ | Model và dữ liệu gửi đi |
| --- | --- |
| Chat, lập trình, đa phiên, Smart HR, tư vấn RAG | Claude Opus 4.7 qua `/v1/messages`. Có thể bao gồm lịch sử và các sản phẩm truy xuất từ MongoDB. |
| Tạo ảnh, biến thể, phác thảo, thay vật thể | `GWAI_IMAGE_MODEL=gpt-image-2.6-flare` qua `/v1/images/generations` và `/v1/images/edits`. Ảnh gốc và mặt nạ khi chỉnh sửa được gửi cùng mô tả. |
| Phân vùng và sửa ảnh | SlimSAM tạo mặt nạ tại máy. Chỉ khi bấm **Sửa vùng đã chọn**, ứng dụng mới gửi ảnh và mặt nạ tới nhà cung cấp ảnh. |
| Dựng video có lời bình | Claude viết ba cảnh từ mô tả. Gemini TTS nhận lời bình. GPT Image qua UniversalAI nhận mô tả của từng ảnh. FFmpeg ghép ảnh và âm thanh trên máy chủ. |

Các đường dẫn trên cùng dùng `https://1gw.gwai.cloud`. Có thể đổi riêng `IMAGE_PROVIDER=openai` trong `backend/.env` để dùng `OPENAI_TOKEN` trực tiếp cho ảnh. Lệnh `npm run check:gwai` kiểm tra Claude. Quyền tạo và sửa ảnh được kiểm tra bằng `npm run test:live`. Xem [khả năng xử lý ảnh của Claude](https://platform.claude.com/docs/en/build-with-claude/vision).

Mặc định dùng `claude-opus-4-7` theo hướng dẫn UniversalAI. Để dùng Sonnet, đặt `GWAI_MODEL=claude-sonnet-4-6` trong cả `backend/.env` và `rag-service/.env` rồi kiểm tra lại bằng `npm run check:gwai`. Khi đổi khóa, cập nhật biến trong vault hoặc dùng `npm run setup:gwai -- --prompt` trên Windows để thay bản lưu mã hóa. Biến môi trường luôn được ưu tiên ở những lần chạy sau. Nếu đã gửi khóa qua chat, hãy thu hồi khóa đó tại nơi cấp và nhập khóa mới qua lời nhắc ẩn.

`npm run test:gwai:mock` kiểm tra giao diện bằng phản hồi giả lập. Để kiểm tra dịch vụ thật sau khi build, chạy

```powershell
$env:VERIFY_CLAUDE='1'
npm run test:live
```

Tìm dòng `Claude live tools passed 5/5` và tên nhà cung cấp của từng công cụ. `setup:gwai`, `check:gwai` và `test:live` gọi API có thể tính phí. Chỉ cấp `GWAI_API_KEY` cho Express và Flask khi chạy riêng hoặc trong container. Khóa gateway và khóa trực tiếp của Anthropic được quản lý độc lập.

### Dựng video có lời bình

Trong `rag-service/.env`, chọn `VIDEO_PROVIDER=storyboard`. Đây là chế độ do `npm run setup:gwai` thiết lập. Flask cần `GWAI_API_KEY` và `GEMINI_KEY` có quyền tổng hợp giọng nói. Cài hoặc cập nhật thư viện bằng `rag-service\.venv\Scripts\python.exe -m pip install -r rag-service/requirements.txt` trên Windows. Gói `imageio-ffmpeg` cung cấp FFmpeg. Bản cài riêng có thể đặt `IMAGEIO_FFMPEG_EXE` trỏ tới tệp thực thi có H.264 và AAC.

Mở **Tạo video AI**, nhập mô tả rồi chọn **Tạo video**. Ngôn ngữ giao diện quyết định giọng đọc tiếng Việt hoặc tiếng Anh. Mỗi lượt hoàn chỉnh gọi Claude một lần, Gemini TTS một lần và GPT Image ba lần. Chi phí phát sinh theo từng yêu cầu, kể cả khi dừng chờ. Ảnh tĩnh có hiệu ứng máy quay và chuyển cảnh. Thời lượng theo lời đọc. Video MP4 1280 × 720 có tiếng và có thể tải về. Trình phát trên web có phụ đề và bản lời bình.

Để dùng lại chế độ video trực tiếp ba giây, đặt `VIDEO_PROVIDER=gemini` rồi khởi động lại Flask. Chế độ này cần hạn mức riêng của Gemini Omni. Không tự chuyển nhà cung cấp khi gặp lỗi.

Sau khi build, chạy `npm run test:live -- --only=video` để thử qua giao diện. Muốn lưu MP4 và phụ đề WebVTT mẫu trong đợt thử, đặt `HUB_LIVE_VIDEO_DIR` trỏ tới một thư mục trống có sẵn.

### Cấu hình Claude từ vault

Phần này dành cho khóa **Anthropic trực tiếp**. Với khóa UniversalAI, dùng `npm run setup:gwai` ở trên. Với khóa Anthropic cấp cho cả tổ chức, đặt `ANTHROPIC_WORKSPACE_ID` theo [hướng dẫn chọn workspace](https://platform.claude.com/docs/en/manage-claude/api-keys) cho cả hai dịch vụ.

1. Tạo khóa API ở [Claude Console](https://platform.claude.com/settings/keys). Nếu đã chia sẻ khóa qua chat, hãy thu hồi khóa đó và tạo khóa mới. Lưu khóa mới vào vault với tên `ANTHROPIC_API_KEY`.
2. Nếu vault hỗ trợ cấp biến môi trường, bật tính năng đó cho PowerShell chạy dự án. Chạy các lệnh dưới đây từ thư mục gốc. Dòng đầu chỉ in `True` hoặc `False`.

```powershell
[bool]$env:ANTHROPIC_API_KEY
npm run setup:claude
```

Khi là `True`, chương trình dùng biến từ vault. Cần cấp biến cho mỗi terminal chạy dự án. Khi là `False` trên Windows, dán khóa vào lời nhắc ẩn của lệnh thiết lập. Sau khi xác thực thành công, cách nhập ẩn lưu khóa đã mã hóa bằng [Windows DPAPI](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/convertfrom-securestring) tại `%LOCALAPPDATA%\VietAIHub\anthropic.dpapi` cho tài khoản Windows hiện tại. Biến môi trường được ưu tiên nếu có cả hai.

`setup:claude` gửi một yêu cầu ngắn cho mỗi model Claude đã chọn. Lệnh chỉ đổi cấu hình sau khi thấy `PASS Claude Messages API`. Lệnh không ghi khóa Claude vào các tệp `.env`. Chạy `npm run check:claude` để thử lại riêng Claude. Cả hai lệnh có thể phát sinh phí API.

| Chức năng | Cấu hình sau khi thiết lập thành công |
| --- | --- |
| Chat, lập trình, hội thoại đa phiên, Smart HR | `CHAT_PROVIDER=anthropic` |
| Tư vấn RAG với MongoDB | `RAG_PROVIDER=anthropic`, `RAG_ROUTER=local` |
| Phiên âm, đọc văn bản và video | `STT_PROVIDER=gemini`, `TTS_PROVIDER=gemini`, `VIDEO_PROVIDER=gemini` |
| Tạo và chỉnh sửa ảnh | `IMAGE_PROVIDER=openai`. SlimSAM tách vùng trên máy. |

Đặt `ANTHROPIC_MODEL` ở hai dịch vụ nếu cần đổi model. Khi dùng bản mã hóa Windows, khởi động từ thư mục gốc bằng `npm run dev` và kiểm thử bằng `npm run test:live` sau khi build. Khi chạy dịch vụ riêng hoặc trong container, cấp `ANTHROPIC_API_KEY` trực tiếp cho Express và Flask từ kho bí mật của môi trường đó.

### Cấu hình OpenAI, Gemini và MongoDB

**[Hướng dẫn lấy khóa, chọn MongoDB cục bộ hoặc Atlas và chạy API thật](./docs/LIVE.md)**

Chạy `npm run setup:ai` trong terminal riêng để nhập khóa OpenAI và Gemini bằng chế độ ẩn. Để dùng MongoDB cục bộ cho dữ liệu mẫu, chạy `npm run setup:mongo`. Lệnh này thay đích kết nối dữ liệu và trạng thái bằng hai cơ sở dữ liệu thử ở `127.0.0.1:27017`. Để giữ cấu hình Atlas, bỏ qua lệnh thiết lập cục bộ.


Điền thông tin kết nối tương ứng vào 3 tệp cấu hình cục bộ (các tệp này đã được loại trừ trong `.gitignore`):

| Tệp cấu hình | Các biến quan trọng | Mô tả |
| :--- | :--- | :--- |
| `frontend/.env.local` | `BACKEND_URL`, `RAG_URL` | URL nội bộ server-to-server (mặc định `http://127.0.0.1:5001` và `http://127.0.0.1:5002`, không có dấu `/` cuối). |
| `backend/.env` | `OPENAI_TOKEN`, `GEMINI_KEY`, `CHAT_PROVIDER`, `TTS_PROVIDER`, `STT_PROVIDER`, `IMAGE_PROVIDER` | Chọn Claude, OpenAI hoặc Gemini cho văn bản. Âm thanh dùng OpenAI hoặc Gemini. Ảnh dùng UniversalAI hoặc OpenAI. |
| `rag-service/.env` | `MONGODB_URI`, `DB_NAME`, `DB_COLLECTION`, `RAG_PROVIDER`, `GEMINI_KEY`, `OPEN_AI_KEY`, `EMBEDDING_MODEL` | Claude hoặc Gemini trả lời. Đặt `RAG_ROUTER=local` để định tuyến bằng mô hình tiếng Việt, hoặc `openai` để dùng `OPEN_AI_KEY`. |

> [!TIP]
> Route Handler đọc `BACKEND_URL` và `RAG_URL` ở máy chủ khi xử lý yêu cầu. Khởi động lại dịch vụ sau khi đổi cấu hình. Mặc định mỗi người được gửi 30 yêu cầu mỗi phút vào mỗi dịch vụ. Đặt `AI_REQUESTS_PER_MINUTE` riêng ở Express và Flask để đổi hạn mức.

### Khởi tạo dữ liệu mẫu & Vector Index cho RAG (Tuỳ chọn)

Nếu bạn sử dụng tính năng **Chatbot RAG Tiếng Việt**, bạn có thể nạp bộ dữ liệu sản phẩm mẫu (giả lập) vào collection thử nghiệm trên MongoDB Atlas:

```powershell
Set-Location rag-service
.\.venv\Scripts\python.exe seed_products.py --yes
Set-Location ..
```

Sau khi chạy script:
1. Mở **MongoDB Atlas → Atlas Search → Create Search Index (JSON Editor)**.
2. Đặt tên index là **`vector_index`** trên collection đã cấu hình, với trường `embedding`, độ đo `cosine` và số chiều (`numDimensions`) đúng theo thông số mà `seed_products.py` in ra màn hình (mặc định `768` với `keepitreal/vietnamese-sbert`).
3. Đảm bảo IP máy chạy đã được cho phép trong **Network Access** của Atlas.

---

## ▶️ Khởi chạy & Kiểm tra

### Chạy đồng thời toàn bộ hệ thống

Từ thư mục gốc:

```powershell
npm run dev
```

Lệnh này kích hoạt `scripts/dev.mjs` để chạy song song cả 3 dịch vụ:

| Dịch vụ | Địa chỉ cục bộ | Endpoint kiểm tra trạng thái (Health Check) |
| :--- | :--- | :--- |
| **Web Frontend** | `http://localhost:3000` | `http://localhost:3000/api/backend/health` |
| **AI API Backend** | `http://127.0.0.1:5001` | `http://127.0.0.1:5001/health` |
| **Vietnamese RAG** | `http://127.0.0.1:5002` | `http://127.0.0.1:5002/health` |

<details>
<summary><b>🔧 Chạy riêng từng dịch vụ độc lập</b></summary>

- **Frontend:** `Set-Location frontend; npm run dev`
- **Backend:** `Set-Location backend; npm run dev`
- **RAG Service:** `Set-Location rag-service; .\.venv\Scripts\python.exe serve.py`

</details>

### Chạy bộ kiểm thử tự động

```powershell
# Từ thư mục gốc, chạy kiểm thử Backend và RAG
npm test
npm --prefix frontend run typecheck
npm --prefix frontend run lint

# Chỉ chạy kiểm thử RAG
python scripts/test-rag.py

# Khi cả ba dịch vụ đang chạy, mở terminal thứ hai tại thư mục gốc
npm run test:integration
```

`npm run test:integration` chạy 42 ca kiểm tra trang Việt/Anh, trạng thái dịch vụ và yêu cầu chưa đăng nhập. Khi đã đặt `TEST_USER`, `TEST_PASSWORD` của tài khoản kiểm thử cục bộ, bộ kiểm thử chạy thêm đăng nhập và 12 ca kiểm tra đầu vào sai, tổng cộng 55 ca. Có thể đặt `TEST_BASE_URL` để đổi địa chỉ mặc định `http://localhost:3000`. Bộ này không gọi model tính phí.

Để kiểm thử trình duyệt, dừng dev vì hai chế độ dùng chung `frontend/.next`. Chạy tại thư mục gốc.

```powershell
npm --prefix frontend run build
node frontend/node_modules/playwright-core/cli.js install chromium --no-shell
npm run test:e2e
npm run test:claude:mock
npm run test:gwai:mock
```

Chỉ cần cài Chromium một lần. Có thể đặt `CHROMIUM_PATH` trỏ tới tệp thực thi Chromium có sẵn để bỏ qua bước cài trình duyệt. Bộ E2E chạy bản standalone, Express và Flask trên các cổng cục bộ riêng, tạo tài khoản tạm và tự dọn sau khi chạy. Hai kịch bản bao gồm thiếu cấu hình và phản hồi mô phỏng. Bộ này dùng micro giả, không yêu cầu khóa AI hay kết nối Atlas.

Để chạy frontend standalone sau khi build, dùng `npm --prefix frontend start`. Xem [hợp đồng tích hợp](./docs/INTEGRATION.md) và [kết quả kiểm thử](./docs/QA-2026-12-31.md).

---

`npm run test:state` kiểm tra bộ nhớ dùng chung trên MongoDB. `npm run test:local` kiểm tra quyền truy cập, truy xuất dữ liệu và phân vùng ảnh thật tại máy. `npm run test:live` gọi thêm các nhà cung cấp đã có khóa, gồm tạo ảnh và video có thể tính phí. Xem [phạm vi và điều kiện chạy](./docs/LIVE.md).

## 📚 Tài liệu chi tiết từng dịch vụ

- 🎨 **[Frontend Documentation (`frontend/README.md`)](./frontend/README.md)** — Cấu trúc App Router đa ngôn ngữ, tuỳ biến giao diện (Theme/Tailwind), bảng route UI và các lệnh phát triển.
- ⚡ **[AI Backend Documentation (`backend/README.md`)](./backend/README.md)** — Danh sách REST API, dữ liệu mẫu, cấu hình Claude, OpenAI, Gemini và xử lý lỗi.
- 🧠 **[Vietnamese RAG Service Documentation (`rag-service/README.md`)](./rag-service/README.md)** — Kiến trúc Semantic Router + Reflection + Vector Search, cấu hình Atlas Index và đặc tả `/api/search`.
- 🔗 **[Integration Notes (`docs/INTEGRATION.md`)](./docs/INTEGRATION.md)** — Hợp đồng tích hợp API và danh sách kiểm tra trước khi triển khai môi trường thực tế (Production).

> [!WARNING]
> Trước khi mở công khai, sử dụng HTTPS, giới hạn ngân sách ở nhà cung cấp AI, WSGI server cho Flask và mạng riêng cho hai dịch vụ phía sau. Khi chạy nhiều worker, cấu hình `HUB_STATE_MONGODB_URI` trên Express và Flask để dùng chung bộ đếm và lưu lịch sử đa phiên. Mặc định khi thiếu biến này, trạng thái chỉ nằm trong từng tiến trình.
