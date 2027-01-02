<div align="center">

# ⚡ Viet AI Hub — AI API Backend

**REST API dùng Express 5.3 và Node.js cho hội thoại AI, xử lý hình ảnh, tổng hợp giọng nói (TTS) và nhận diện giọng nói (STT)**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.24.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.3-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![ESM](https://img.shields.io/badge/Module-ES_Modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](./package.json)
[![OpenAI](https://img.shields.io/badge/Provider-OpenAI_HTTP_API-412991?style=flat-square&logo=openai&logoColor=white)](https://platform.openai.com/)

[← Quay lại README chính](../README.md) •
[Hội thoại, lịch sử và studio](../README.md#tinh-nang) •
[Kiến trúc](#-kiến-trúc--vai-trò) •
[Cài đặt & Chạy](#-cài-đặt--khởi-chạy) •
[Cấu hình](#cau-hinh) •
[Danh sách Endpoints](#-danh-sách-api-endpoints) •
[Kiểm thử](#-kiểm-thử)

</div>

---

## 🧩 Kiến trúc & Vai trò

`backend` kết nối giao diện với Claude, OpenAI và Gemini bằng `fetch` tích hợp trong Node.js.

```mermaid
flowchart LR
    Proxy["Frontend Proxy (/api/backend/*)"] --> App["Express Server (:5001)"]
    App --> Validator["Kiểm tra & Chuẩn hoá Payload"]
    Validator --> Client["Claude, OpenAI và Gemini (providers.js)"]
    Client --> Chat["Chat Completions"]
    Client --> Image["Image Generation & Edits"]
    Client --> Audio["Text-to-Speech & Transcriptions"]
```

### Cấu trúc thư mục

```text
backend/
├── controllers/
│   ├── aiDemo/                  # Xử lý nghiệp vụ từng nhóm tính năng (Chat, Image, TTS, STT)
│   └── aiDemo.controller.js     # Bộ định tuyến /ai-demos/*
├── tests/                       # Bộ kiểm thử hợp đồng API với node:test
├── app.js                       # Khởi tạo Express, CORS, Gzip Compression & Error Handler
├── providers.js                 # Chọn nhà cung cấp, chuẩn hóa nội dung và vai trò hội thoại
├── openai-client.js             # HTTP Client gọi trực tiếp OpenAI REST API
├── utils.js                     # Hàm kiểm tra hợp lệ dữ liệu đầu vào
├── .env.example                 # Mẫu cấu hình biến môi trường
└── package.json                 # Khai báo ES Module & scripts
```

---

## 🚀 Cài đặt & Khởi chạy

Yêu cầu **Node.js 22.24.0 trở lên**. Kiểm tra phiên bản bằng `node --version` trước khi cài đặt.

```powershell
Set-Location backend

# 1. Cài đặt thư viện
npm ci

# 2. Tạo file cấu hình từ mẫu và điền OPENAI_TOKEN
if (!(Test-Path .env)) { Copy-Item .env.example .env }

# 3. Chạy chế độ phát triển (tự động reload khi sửa file với node --watch)
npm run dev
```

Đối với môi trường chạy thường (không watch):

```powershell
npm start
```

Khi khởi động thành công, dịch vụ lắng nghe mặc định tại `http://127.0.0.1:5001`.

---

<a id="cau-hinh"></a>

## ⚙️ Cấu hình biến môi trường

Chi tiết các biến trong `backend/.env`:

| Biến môi trường | Giá trị mặc định | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `HOST` | `127.0.0.1` | Không | Địa chỉ IP bind của Express server. |
| `PORT` | `5001` | Không | Cổng lắng nghe HTTP. |
| `CORS_ORIGIN` | `http://localhost:3000` | Không | Origin được phép gọi trực tiếp từ trình duyệt. |
| `OPENAI_TOKEN` | *(trống)* | Khi dùng `openai` | Khóa cho các yêu cầu trực tiếp tới OpenAI. |
| `GEMINI_KEY` | *(trống)* | Khi dùng Gemini | Lưu ở phía máy chủ, chạy `npm run setup:ai` từ thư mục gốc. |
| `CHAT_PROVIDER` | `openai` | Không | `gwai`, `anthropic`, `openai` hoặc `gemini` cho chat, lập trình, hội thoại đa phiên và JD. |
| `GWAI_API_KEY` | *(trống)* | Khi dùng `gwai` | Khóa UniversalAI. [Thiết lập gateway](../README.md#claude-qua-universalai-gateway). |
| `GWAI_MODEL` | `claude-opus-4-7` | Không | Tên model tại UniversalAI, có thể đổi sang `claude-sonnet-4-6`. |
| `IMAGE_PROVIDER` | `openai` | Không | Chọn `gwai` để gửi yêu cầu tạo ảnh, biến thể, phác thảo và sửa theo mặt nạ qua UniversalAI. |
| `GWAI_IMAGE_MODEL` | `gpt-image-2.6-flare` | Không | Model ảnh dùng `GWAI_API_KEY`. Quyền truy cập của tài khoản có thể khác nhau giữa các model. |
| `ANTHROPIC_API_KEY` | *(trống)* | Khi dùng `anthropic` | Cấp biến từ vault. Xem [thiết lập Claude](../README.md#cấu-hình-claude-từ-vault). |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | Không | Model gọi qua [Messages API](https://platform.claude.com/docs/en/api/messages/create). |
| `TTS_PROVIDER`, `STT_PROVIDER` | `openai` | Không | Chọn `openai` hoặc `gemini` cho đọc văn bản và phiên âm. |
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL` | `gemini-3.5-flash-lite`, `gemini-3.8-flash-tts` | Không | Model cho chat, phiên âm và đọc văn bản. |
| `OPENAI_CHAT_MODEL` | `gpt-6-luna` | Không | Model sử dụng cho tính năng hội thoại `/ai-demos/chat`. |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2.6-flare` | Không | Model tạo và chỉnh sửa hình ảnh. |
| `OPENAI_TTS_MODEL` | `gpt-realtime-2.1-mini` | Không | Model chuyển văn bản thành âm thanh. |
| `OPENAI_STT_MODEL` | `gpt-transcribe` | Không | Model nhận diện giọng nói thành văn bản. |

> [!WARNING]
> TTS mặc định dùng WebSocket Realtime và trả WAV đơn kênh 24 kHz. Chỉ cấu hình Speech API cũ để tương thích nếu tài khoản còn hỗ trợ. [Tài liệu OpenAI](https://developers.openai.com/api/docs/guides/text-to-speech)

---

## 🔌 Danh sách API Endpoints

*(Giới hạn kích thước JSON body tối đa: `20MB` để hỗ trợ truyền tải ảnh Base64 và buffer âm thanh).*

### 1. Hệ thống & Trạng thái

| Phương thức | Đường dẫn | Phản hồi mẫu | Mô tả |
| :---: | :--- | :--- | :--- |
| `GET` | `/` | `200 OK` (Text) | Kiểm tra nhanh trạng thái trực tuyến của API. |
| `GET` | `/health` | `{"status":"ok","service":"backend"}` | Chỉ trả chi tiết khi có khóa dịch vụ hợp lệ. |

### 2. Tính năng AI (`/ai-demos/*`)

Các POST dùng [schema Zod](contracts.js). Xem [OpenAPI](openapi.json) cho cấu trúc đầy đủ, gồm biến thể JSON, SSE và lỗi. Sau khi thay đổi schema, chạy `npm run api:generate` tại thư mục gốc.

Với yêu cầu tạo văn bản, xem các biến `CHAT_RETRIES`, `CHAT_FALLBACK_PROVIDER` và `CHAT_CACHE_SECONDS` trong [cấu hình mẫu](.env.example).

Chạy `npm run setup:auth` từ thư mục gốc. Next.js xác minh phiên và gửi định danh người dùng cùng khóa dịch vụ qua mạng nội bộ. Express kiểm tra cả hai trước khi đọc JSON và giới hạn số yêu cầu mỗi phút bằng `AI_REQUESTS_PER_MINUTE` (mặc định 30).

| Phương thức | Đường dẫn | Payload đầu vào (JSON) | Phản hồi thành công (`200 OK`) |
| :---: | :--- | :--- | :--- |
| `POST` | `/ai-demos/chat` | `{ "questions": [{ "role": "user", "content": "..." }] }` | `{ "role": "assistant", "content": "..." }` |
| `POST` | `/ai-demos/generate-image` | `{ "prompt": "Mô tả hình ảnh...", "size": "1536x1024" }` | `{ "b64_json": "<chuỗi_base64>" }` |
| `POST` | `/ai-demos/generate-image-variation` | `{ "base64": "<chuỗi_ảnh_base64>" }` | `{ "b64_json": "<chuỗi_base64>" }` |
| `POST` | `/ai-demos/audio` | `{ "question": "Văn bản cần đọc..." }` | `{ "audio": { "type": "Buffer", "data": [...] } }` |
| `POST` | `/ai-demos/speech-to-text` | `{ "buffer": { "type": "Buffer", "data": [...] } }` | `{ "text": "Nội dung văn bản nhận diện..." }` |
| `POST` | `/ai-demos/lang-chain-chat` | `{sessionId, message}` hoặc `{sessionId, reset:true}` | `{role,content}` hoặc `{ok,sessionId}` |
| `POST` | `/ai-demos/generate-jd` | `{title,lang}` | `{generated_sequences}` |
| `POST` | `/ai-demos/replace-object` | `{base64Original, base64Masked, prompt}` | `{b64_json,image}` |
| `POST` | `/ai-demos/sketch-to-image` | `{base64,prompt}` | `{b64_json,image}` |

AI Photo Studio hỗ trợ `1024x1024` (mặc định khi tạo ảnh), `1536x1024` và `1024x1536`. Nếu ảnh trả về khác kích thước đã chọn, backend dùng Sharp để thu phóng theo tỷ lệ và cắt ở giữa khung hình. Quy tắc này áp dụng cho từng ảnh trong lô và cho biến thể có truyền `size`. Các thao tác chỉnh sửa không truyền `size` giữ nguyên kích thước do nhà cung cấp trả về.

Phân vùng và tạo video do Flask xử lý qua `/api/rag/segment-data` và `/api/rag/video`. Xem [cấu hình thật](../rag-service/README.md).

---

## 🧪 Kiểm thử

Sử dụng trình chạy test tích hợp sẵn của Node.js (`node --test`), không cần kết nối mạng hay khoá API thật:

```powershell
npm test
```
