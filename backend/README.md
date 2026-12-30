<div align="center">

# ⚡ Viet AI Hub — AI API Backend

**Dịch vụ REST API tốc độ cao trên nền Express & Node.js 22+ cung cấp hội thoại AI, xử lý hình ảnh, tổng hợp giọng nói (TTS) và nhận diện giọng nói (STT)**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![ESM](https://img.shields.io/badge/Module-ES_Modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](./package.json)
[![OpenAI](https://img.shields.io/badge/Provider-OpenAI_HTTP_API-412991?style=flat-square&logo=openai&logoColor=white)](https://platform.openai.com/)

[← Quay lại README chính](../README.md) •
[Kiến trúc](#-kiến-trúc--vai-trò) •
[Cài đặt & Chạy](#-cài-đặt--khởi-chạy) •
[Cấu hình](#-cấu-hình-biến-môi-trường) •
[Danh sách Endpoints](#-danh-sách-api-endpoints) •
[Kiểm thử](#-kiểm-thử)

</div>

---

## 🧩 Kiến trúc & Vai trò

`backend` đóng vai trò cổng giao tiếp trung gian an toàn giữa ứng dụng Web Frontend và các dịch vụ OpenAI API, sử dụng `fetch` gốc của **Node.js 22+** (không phụ thuộc vào SDK nặng bên thứ ba):

```mermaid
flowchart LR
    Proxy["Frontend Proxy (/api/backend/*)"] --> App["Express Server (:5001)"]
    App --> Validator["Kiểm tra & Chuẩn hoá Payload"]
    Validator --> Client["OpenAI HTTP Client (openai-client.js)"]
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
├── openai-client.js             # HTTP Client gọi trực tiếp OpenAI REST API
├── utils.js                     # Hàm kiểm tra hợp lệ dữ liệu đầu vào
├── .env.example                 # Mẫu cấu hình biến môi trường
└── package.json                 # Khai báo ES Module & scripts
```

---

## 🚀 Cài đặt & Khởi chạy

Yêu cầu **Node.js >= 22**.

```powershell
Set-Location backend

# 1. Cài đặt thư viện
npm install

# 2. Tạo file cấu hình từ mẫu và điền OPENAI_TOKEN
Copy-Item .env.example .env

# 3. Chạy chế độ phát triển (tự động reload khi sửa file với node --watch)
npm run dev
```

Đối với môi trường chạy thường (không watch):

```powershell
npm start
```

Khi khởi động thành công, dịch vụ lắng nghe mặc định tại `http://127.0.0.1:5001`.

---

## ⚙️ Cấu hình biến môi trường

Chi tiết các biến trong `backend/.env`:

| Biến môi trường | Giá trị mặc định | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `HOST` | `127.0.0.1` | Không | Địa chỉ IP bind của Express server. |
| `PORT` | `5001` | Không | Cổng lắng nghe HTTP. |
| `CORS_ORIGIN` | `http://localhost:3000` | Không | Origin được phép gọi trực tiếp từ trình duyệt. |
| `OPENAI_TOKEN` | *(trống)* | **Có** | Khoá API OpenAI (`sk-...`). |
| `OPENAI_CHAT_MODEL` | `gpt-4o-mini` | Không | Model sử dụng cho tính năng hội thoại `/ai-demos/chat`. |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2.6-flare` | Không | Model tạo và chỉnh sửa hình ảnh. |
| `OPENAI_TTS_MODEL` | `tts-1` | Không | Model chuyển văn bản thành âm thanh. |
| `OPENAI_STT_MODEL` | `gpt-transcribe` | Không | Model nhận diện giọng nói thành văn bản. |

> [!WARNING]
> Endpoint âm thanh truyền thống dùng model `tts-1` dự kiến ngừng hỗ trợ vào ngày `06/01/2027`. Khi nâng cấp dài hạn, nên chuyển sang chuẩn **Realtime / Audio API** thế hệ mới tương ứng với tài khoản của bạn.

---

## 🔌 Danh sách API Endpoints

*(Giới hạn kích thước JSON body tối đa: `20MB` để hỗ trợ truyền tải ảnh Base64 và buffer âm thanh).*

### 1. Hệ thống & Trạng thái

| Phương thức | Đường dẫn | Phản hồi mẫu | Mô tả |
| :---: | :--- | :--- | :--- |
| `GET` | `/` | `200 OK` (Text) | Kiểm tra nhanh trạng thái trực tuyến của API. |
| `GET` | `/health` | `{"status":"ok","service":"backend","configured":true}` | Báo cáo trạng thái dịch vụ và việc đã nạp `OPENAI_TOKEN` hay chưa. |

### 2. Tính năng AI (`/ai-demos/*`)

| Phương thức | Đường dẫn | Payload đầu vào (JSON) | Phản hồi thành công (`200 OK`) |
| :---: | :--- | :--- | :--- |
| `POST` | `/ai-demos/chat` | `{ "questions": [{ "role": "user", "content": "..." }] }` | `{ "role": "assistant", "content": "..." }` |
| `POST` | `/ai-demos/generate-image` | `{ "prompt": "Mô tả hình ảnh..." }` | `{ "b64_json": "<chuỗi_base64>" }` |
| `POST` | `/ai-demos/generate-image-variation` | `{ "base64": "<chuỗi_ảnh_base64>" }` | `{ "b64_json": "<chuỗi_base64>" }` |
| `POST` | `/ai-demos/audio` | `{ "question": "Văn bản cần đọc..." }` | `{ "audio": { "type": "Buffer", "data": [...] } }` |
| `POST` | `/ai-demos/speech-to-text` | `{ "buffer": { "type": "Buffer", "data": [...] } }` | `{ "text": "Nội dung văn bản nhận diện..." }` |

> [!NOTE]
> Các đường dẫn mở rộng chưa tích hợp backend xử lý (`/ai-demos/lang-chain-chat`, `/ai-demos/generate-jd`, `/ai-demos/replace-object`, `/ai-demos/sketch-to-image`, `/ai-demos/segment-data`) được thiết lập trả về mã **`501 Not Implemented`** một cách tường minh để giao diện hiển thị trạng thái thông báo rõ ràng.

---

## 🧪 Kiểm thử

Sử dụng trình chạy test tích hợp sẵn của Node.js (`node --test`), không cần kết nối mạng hay khoá API thật:

```powershell
npm test
```
