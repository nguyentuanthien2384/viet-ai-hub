<div align="center">

# 🇻🇳 Viet AI Hub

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
2. **Vietnamese RAG Service (`Flask`)** — Hệ thống tư vấn thông minh tiếng Việt kết hợp **Semantic Router**, **Query Reflection**, **SentenceTransformers** (`vietnamese-sbert`), **MongoDB Atlas Vector Search** và **Google Gemini**.

> [!IMPORTANT]
> Toàn bộ khoá truy cập AI (`OPENAI_TOKEN`, `GEMINI_KEY`, `OPEN_AI_KEY`) chỉ được lưu trữ ở tầng dịch vụ backend/RAG. Trình duyệt giao tiếp thông qua cơ chế **Server-side Proxy Rewrites** của Next.js, tuyệt đối không phơi lộ secret qua biến `NEXT_PUBLIC_*`.

---

## 🏗 Kiến trúc hệ thống

```mermaid
flowchart LR
    Browser["🌐 Trình duyệt"]

    subgraph Frontend["Frontend (Next.js :3000)"]
        UI["Giao diện React 19 + Tailwind"]
        Proxy["Next.js Server Rewrites"]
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
    Atlas[("🍃 MongoDB Atlas Vector Search")]

    Browser --> UI
    UI --> Proxy
    Proxy -->|"/api/backend/*"| ExpressAPI
    Proxy -->|"/api/rag/*"| Router
    ExpressAPI --> OpenAI
    Router -->|"Chitchat"| Gemini
    Router -->|"Tra cứu sản phẩm"| Reflect
    Reflect --> Retriever
    Retriever <--> Atlas
    Retriever --> Gemini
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
| **AI Chat Bot** | `/ai/chat/chat-bot` | `backend` (`/ai-demos/chat`) | ✅ Hoạt động |
| **Chatbot RAG Tiếng Việt** | `/ai/chat/rag-chat-bot` | `rag-service` (`/api/search`) | ✅ Hoạt động |
| **Tạo & Biến thể Ảnh AI** | `/ai/chat/photo` | `backend` (`/ai-demos/generate-image*`) | ✅ Hoạt động |
| **Text to Speech (TTS)** | `/ai/chat/text-to-speech` | `backend` (`/ai-demos/audio`) | ✅ Hoạt động |
| **Speech Recognition (STT)** | `/ai/chat/speech-recognition` | `backend` (`/ai-demos/speech-to-text`) | ✅ Hoạt động |
| **Các trang Demo UI mở rộng** | `/ai/chat/sketch-to-image`, `replace-object`, `segment-inpaint`, `lang-chain-chat`, `smart-hr` | Giao diện mẫu (trả `HTTP 501` ở backend) | 🧪 UI Preview |

---

## 🚀 Cài đặt nhanh

### Yêu cầu hệ thống

| Công cụ | Phiên bản khuyến nghị | Ghi chú |
| :--- | :--- | :--- |
| **Node.js & npm** | `>= 22.x` | Bắt buộc cho `backend` và `frontend` |
| **Python** | `3.11` hoặc `3.12` | Dùng tạo môi trường ảo `.venv` trong `rag-service` |
| **Tài khoản dịch vụ** | OpenAI, Google Gemini, MongoDB Atlas | Cần thiết khi gọi thực tế các tính năng AI & Vector Search |

### Bước 1 — Cài đặt thư viện (Windows PowerShell)

Từ thư mục gốc `viet-ai-hub`:

```powershell
# 1. Cài đặt dependencies cho backend và frontend
npm --prefix backend install
Set-Location frontend; npm install; Set-Location ..

# 2. Tạo file biến môi trường từ file mẫu
Copy-Item frontend/.env.example frontend/.env.local
Copy-Item backend/.env.example backend/.env
Copy-Item rag-service/.env.example rag-service/.env

# 3. Khởi tạo môi trường ảo Python 3.11 và cài đặt thư viện cho RAG Service
Set-Location rag-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location ..
```

<details>
<summary><b>🐧 Hướng dẫn cài đặt trên macOS / Linux</b></summary>

```bash
npm --prefix backend install
(cd frontend && npm install)

cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
cp rag-service/.env.example rag-service/.env

cd rag-service
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cd ..
```

</details>

---

## ⚙️ Cấu hình môi trường

Điền thông tin kết nối tương ứng vào 3 tệp cấu hình cục bộ (các tệp này đã được loại trừ trong `.gitignore`):

| Tệp cấu hình | Các biến quan trọng | Mô tả |
| :--- | :--- | :--- |
| `frontend/.env.local` | `BACKEND_URL`, `RAG_URL` | URL nội bộ server-to-server (mặc định `http://127.0.0.1:5001` và `http://127.0.0.1:5002`, không có dấu `/` cuối). |
| `backend/.env` | `OPENAI_TOKEN`, `OPENAI_*_MODEL` | API Key của OpenAI và tên model cho Chat, Image, TTS, STT. |
| `rag-service/.env` | `MONGODB_URI`, `DB_NAME`, `DB_COLLECTION`, `GEMINI_KEY`, `OPEN_AI_KEY`, `EMBEDDING_MODEL` | Kết nối MongoDB Atlas, khoá Gemini (sinh câu trả lời), khoá OpenAI (Router & Reflection) và model nhúng vector. |

> [!TIP]
> Cấu hình `BACKEND_URL` và `RAG_URL` trong `frontend/.env.local` cần được đặt chính xác **trước khi chạy `next build`**, vì bảng định tuyến rewrites được ghi cố định vào manifest lúc build.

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
# Chạy kiểm thử hợp đồng API của Backend
npm --prefix backend test

# Chạy kiểm thử đơn vị của RAG Service bằng môi trường ảo
.\rag-service\.venv\Scripts\python.exe -m unittest discover -s rag-service/tests
```

---

## 📚 Tài liệu chi tiết từng dịch vụ

- 🎨 **[Frontend Documentation (`frontend/README.md`)](./frontend/README.md)** — Cấu trúc App Router đa ngôn ngữ, tuỳ biến giao diện (Theme/Tailwind), bảng route UI và các lệnh phát triển.
- ⚡ **[AI Backend Documentation (`backend/README.md`)](./backend/README.md)** — Danh sách REST API endpoints, payload mẫu, cấu hình model OpenAI và xử lý lỗi.
- 🧠 **[Vietnamese RAG Service Documentation (`rag-service/README.md`)](./rag-service/README.md)** — Kiến trúc Semantic Router + Reflection + Vector Search, cấu hình Atlas Index và đặc tả `/api/search`.
- 🔗 **[Integration Notes (`docs/INTEGRATION.md`)](./docs/INTEGRATION.md)** — Hợp đồng tích hợp API và danh sách kiểm tra trước khi triển khai môi trường thực tế (Production).

> [!WARNING]
> **Lưu ý khi triển khai Production:** Không triển khai công khai (public) khi chưa bổ sung cơ chế xác thực người dùng, giới hạn tần suất gọi API (rate limiting / quota), WSGI server chuyên dụng cho Flask (như Gunicorn/Waitress) và kiểm soát hạn mức chi phí trên tài khoản nhà cung cấp AI.
