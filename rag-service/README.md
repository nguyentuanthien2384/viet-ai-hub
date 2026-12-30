<div align="center">

# 🧠 Viet AI Hub — Vietnamese RAG Service

**Dịch vụ Truy xuất & Tư vấn Tiếng Việt thông minh với Semantic Router, Query Reflection, MongoDB Atlas Vector Search & Google Gemini**

[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-GenAI_SDK-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
[![SentenceTransformers](https://img.shields.io/badge/Embedding-vietnamese--sbert-FFB000?style=flat-square)](https://www.sbert.net/)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-Vector_Search-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/products/platform/atlas-vector-search)

[← Quay lại README chính](../README.md) •
[Kiến trúc xử lý](#-kiến-trúc-luồng-xử-lý) •
[Cài đặt](#-cài-đặt) •
[Cấu hình](#-cấu-hình-biến-môi-trường) •
[Dữ liệu & Vector Index](#-khởi-tạo-dữ-liệu--vector-index) •
[Đặc tả API](#-đặc-tả-api)

</div>

---

## 📖 Giới thiệu

`rag-service` là dịch vụ vi mô viết bằng **Flask** đảm nhiệm bài toán hội thoại tư vấn bán hàng và tra cứu tri thức tiếng Việt theo thời gian thực. Thay vì đẩy mọi câu hỏi của người dùng thẳng vào cơ sở dữ liệu vector, dịch vụ kết hợp **4 tầng xử lý thông minh**:

1. **Semantic Router (Định tuyến ngữ nghĩa):** Phân loại tức thời ý định câu hỏi dựa trên độ tương đồng cosine (`products` — hỏi thông tin sản phẩm/giá/ưu đãi, hoặc `chitchat` — giao tiếp tự nhiên).
2. **Query Reflection (Tái cấu trúc ngữ cảnh):** Tóm lược lịch sử hội thoại đa lượt để viết lại câu hỏi tiếp nối (ví dụ: *"Còn bản 512GB giá bao nhiêu?"*) thành một câu truy vấn tiếng Việt độc lập, đầy đủ ngữ cảnh.
3. **Vietnamese Vector Search:** Nhúng câu hỏi bằng mô hình ngôn ngữ tiếng Việt (`keepitreal/vietnamese-sbert`) và truy xuất top tài liệu liên quan nhất qua `$vectorSearch` trên **MongoDB Atlas**.
4. **Grounded Generation:** Ghép ngữ cảnh sản phẩm thực tế vào prompt kiểm soát chặt chẽ (chống bịa đặt giá/khuyến mãi) trước khi sinh câu trả lời bằng **Google Gemini**.

---

## 🔄 Kiến trúc luồng xử lý

```mermaid
flowchart TD
    Req["📩 POST /api/search (Lịch sử hội thoại)"] --> Validate["Kiểm tra & Chuẩn hoá dữ liệu (contracts.py)"]
    Validate --> Router{"🧭 Semantic Router (Cosine Similarity)"}

    Router -->|"Nhánh: chitchat"| DirectLLM["✨ Google Gemini LLM"]
    DirectLLM --> Resp["📤 Phản hồi JSON (role: model)"]

    Router -->|"Nhánh: products"| Reflect["🪞 Query Reflection (Viết lại câu hỏi độc lập)"]
    Reflect --> Embed["🧬 SentenceTransformer (vietnamese-sbert)"]
    Embed --> Atlas[("🍃 MongoDB Atlas ($vectorSearch)")]
    Atlas --> CheckData{"Có dữ liệu phù hợp?"}

    CheckData -->|"Không tìm thấy"| Fallback["Trả lời thông báo chưa có sản phẩm phù hợp"]
    CheckData -->|"Tìm thấy sản phẩm"| Augment["📝 Ghép Prompt (Tên + Giá + Ưu đãi)"]
    Augment --> RAGLLM["✨ Google Gemini LLM"]
    Fallback --> Resp
    RAGLLM --> Resp
```

### Cấu trúc thư mục

```text
rag-service/
├── data/
│   └── products.sample.json     # Bộ dữ liệu sản phẩm giả lập dùng để kiểm thử nhanh
├── embeddings/                  # Các lớp bọc Embedding (SentenceTransformer, OpenAI, Google)
├── rag/
│   └── core.py                  # Lõi kết nối MongoDB Atlas, tạo vector & $vectorSearch
├── reflection/
│   └── core.py                  # Module viết lại câu hỏi độc lập từ lịch sử đa lượt
├── semantic_router/             # Bộ định tuyến ý định (products vs chitchat) & tập câu mẫu
├── tests/                       # Bộ kiểm thử đơn vị (unittest)
├── contracts.py                 # Kiểm tra hợp lệ & chuẩn hoá lịch sử chat đầu vào
├── seed_products.py             # Script nhúng vector và nạp sản phẩm mẫu lên Atlas
├── serve.py                     # Ứng dụng HTTP Flask (/health, /api/search)
├── requirements.txt             # Danh sách thư viện Python chính
└── requirements-optional.txt    # Thư viện mở rộng tuỳ chọn (Vertex AI, Mistral, FastEmbed)
```

---

## 🛠 Cài đặt

Yêu cầu **Python 3.11 hoặc 3.12** (khuyến nghị dùng môi trường ảo `.venv` đặt ngay trong `rag-service/` để tương thích với trình khởi chạy `npm run dev` ở thư mục gốc).

### Windows PowerShell

```powershell
Set-Location rag-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### macOS / Linux

```bash
cd rag-service
python3.11 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt
```

<details>
<summary><b>📦 Cài đặt thêm các nhà cung cấp Embedding tuỳ chọn</b></summary>

Nếu bạn muốn mở rộng sang Vertex AI, Mistral hoặc FastEmbed thay cho cấu hình mặc định:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-optional.txt
```

</details>

---

## ⚙️ Cấu hình biến môi trường

Sao chép tệp mẫu `.env.example` sang `.env`:

```powershell
Copy-Item .env.example .env
```

Chi tiết các biến trong `.env`:

| Biến môi trường | Mặc định | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `HOST` | `127.0.0.1` | Không | Địa chỉ lắng nghe của Flask server. |
| `PORT` | `5002` | Không | Cổng HTTP của dịch vụ RAG. |
| `CORS_ORIGIN` | `http://localhost:3000` | Không | Origin được phép gọi trực tiếp qua trình duyệt. |
| `MONGODB_URI` | *(trống)* | **Có** | Chuỗi kết nối `mongodb+srv://...` tới cụm MongoDB Atlas. |
| `DB_NAME` | `protonx_ai` | **Có** | Tên cơ sở dữ liệu trên MongoDB Atlas. |
| `DB_COLLECTION` | `products` | **Có** | Tên collection lưu trữ tài liệu sản phẩm kèm vector. |
| `EMBEDDING_MODEL` | `keepitreal/vietnamese-sbert` | Không | Model HuggingFace dùng nhúng câu hỏi & tài liệu sản phẩm. |
| `GEMINI_KEY` | *(trống)* | **Có** | API Key của Google Gemini để sinh câu trả lời. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Không | Tên model Gemini sử dụng cho hội thoại và tư vấn. |
| `OPEN_AI_KEY` | *(trống)* | **Có** | API Key của OpenAI phục vụ Semantic Router & Reflection. |
| `OPEN_AI_EMBEDDING_MODEL` | `text-embedding-3-small` | Không | Model nhúng dùng để phân loại ý định trong Semantic Router. |
| `REFLECTION_MODEL` | `gpt-4o-mini` | Không | Model dùng để viết lại câu hỏi độc lập từ lịch sử hội thoại. |

> [!NOTE]
> Các thành phần AI và kết nối MongoDB được **khởi tạo trễ (lazy initialization)** ở request `/api/search` hợp lệ đầu tiên. Nhờ đó dịch vụ khởi động rất nhanh và endpoint `/health` luôn sẵn sàng phản hồi.

---

## 🗄 Khởi tạo dữ liệu & Vector Index

### 1. Nạp dữ liệu mẫu (Tuỳ chọn)

Script `seed_products.py` đọc dữ liệu sản phẩm giả lập từ `data/products.sample.json`, tính toán vector nhúng bằng `EMBEDDING_MODEL` và cập nhật an toàn (`upsert`) lên collection thử nghiệm của bạn:

```powershell
.\.venv\Scripts\python.exe seed_products.py --yes
```

> [!TIP]
> Lần chạy đầu tiên sẽ tự động tải trọng số mô hình `keepitreal/vietnamese-sbert` từ HuggingFace Hub về bộ nhớ đệm cục bộ.

### 2. Tạo Vector Search Index trên MongoDB Atlas

Trên giao diện **MongoDB Atlas → Atlas Search → Create Search Index → Atlas Vector Search (JSON Editor)**, chọn đúng database/collection và tạo index có tên **`vector_index`** với định nghĩa JSON sau:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    }
  ]
}
```

*(Lưu ý: Nếu bạn đổi `EMBEDDING_MODEL` sang mô hình khác, hãy đặt `numDimensions` khớp với số chiều mà `seed_products.py` in ra).*

### Định dạng tài liệu sản phẩm trong Collection

Mỗi bản ghi sản phẩm trong MongoDB cần có các trường cơ bản sau để `rag/core.py` trích xuất thông tin tư vấn:

| Trường | Kiểu dữ liệu | Ý nghĩa |
| :--- | :--- | :--- |
| `title` | `string` | Tên đầy đủ của sản phẩm |
| `current_price` | `string` | Giá bán hiển thị (ví dụ: `"25,490,000 ₫"`) |
| `color_options` | `string[]` | Danh sách tuỳ chọn màu sắc |
| `product_promotion` | `string` | Chi tiết chương trình khuyến mãi / ưu đãi đi kèm |
| `embedding` | `number[]` | Mảng số thực biểu diễn vector ngữ nghĩa của sản phẩm |

---

## 🔌 Đặc tả API

Khởi chạy máy chủ độc lập:

```powershell
.\.venv\Scripts\python.exe serve.py
```

### 1. Kiểm tra trạng thái — `GET /health`

**Phản hồi `200 OK`:**

```json
{
  "configured": true,
  "initialized": false,
  "service": "rag",
  "status": "ok"
}
```

- `configured: true` xác nhận đã khai báo đủ 5 biến bắt buộc (`MONGODB_URI`, `DB_NAME`, `DB_COLLECTION`, `GEMINI_KEY`, `OPEN_AI_KEY`).
- `initialized: true` khi bộ ba Router, Reflection và RAG đã được nạp thành công.

### 2. Truy vấn hội thoại RAG — `POST /api/search`

Nhận mảng lịch sử hội thoại theo định dạng `role` (`user` | `model`) và `parts` (tối đa 50 lượt, mỗi tin nhắn tối đa 8.000 ký tự).

**Ví dụ Request:**

```bash
curl -X POST http://127.0.0.1:5002/api/search \
  -H "Content-Type: application/json" \
  -d '[
    {
      "role": "user",
      "parts": [{ "text": "Tư vấn giúp mình điện thoại chụp ảnh đẹp tầm 25 triệu" }]
    }
  ]'
```

**Phản hồi thành công (`200 OK`):**

```json
{
  "role": "model",
  "parts": [
    {
      "text": "Dạ trong tầm giá khoảng 25 triệu, cửa hàng hiện có mẫu..."
    }
  ]
}
```

**Bảng mã trạng thái lỗi:**

| HTTP Status | Nguyên nhân |
| :---: | :--- |
| `400 Bad Request` | Payload không phải mảng hợp lệ, sai `role`, rỗng nội dung hoặc lượt cuối không phải từ `user`. |
| `503 Service Unavailable` | Thiếu biến môi trường bắt buộc trong `.env`. |
| `502 Bad Gateway` | Lỗi kết nối tới nhà cung cấp AI hoặc cấu hình Vector Search Index trên Atlas chưa sẵn sàng. |

---

## 🧪 Kiểm thử

Chạy bộ kiểm thử hợp đồng dữ liệu đầu vào (`tests/`):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```
