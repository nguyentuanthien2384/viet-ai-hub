<div align="center">

# 🧠 Viet AI Hub — Vietnamese RAG Service

**Dịch vụ tư vấn Việt – Anh với MongoDB cục bộ hoặc Atlas Vector Search và Claude hoặc Gemini**

Xem [cấu hình hàng đợi, worker, cache và CUDA](.env.example) và [kết quả kiểm thử GPU, thời gian nạp mô hình](../deploy/reports/2027-01-01-p2.md#gpu-và-cách-chạy-lại).

[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-GenAI_SDK-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
[![SentenceTransformers](https://img.shields.io/badge/Embedding-vietnamese--sbert-FFB000?style=flat-square)](https://www.sbert.net/)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-Vector_Search-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/products/platform/atlas-vector-search)

[← Quay lại README chính](../README.md) •
[Kiến trúc xử lý](#-kiến-trúc-luồng-xử-lý) •
[Cài đặt](#-cài-đặt) •
[Cấu hình](#cau-hinh) •
[Dữ liệu & Vector Index](#-khởi-tạo-dữ-liệu--vector-index) •
[Đặc tả API](#-đặc-tả-api)

</div>

---

## 📖 Giới thiệu

`rag-service` là dịch vụ vi mô viết bằng **Flask** đảm nhiệm bài toán hội thoại tư vấn bán hàng và tra cứu tri thức tiếng Việt theo thời gian thực. Thay vì đẩy mọi câu hỏi của người dùng thẳng vào cơ sở dữ liệu vector, dịch vụ kết hợp **4 tầng xử lý thông minh**:

1. **Semantic Router (Định tuyến ngữ nghĩa):** Phân loại tức thời ý định câu hỏi dựa trên độ tương đồng cosine (`products` — hỏi thông tin sản phẩm/giá/ưu đãi, hoặc `chitchat` — giao tiếp tự nhiên).
2. **Query Reflection (Tái cấu trúc ngữ cảnh):** Tóm lược lịch sử hội thoại đa lượt để viết lại câu hỏi tiếp nối (ví dụ: *"Còn bản 512GB giá bao nhiêu?"*) thành một câu truy vấn tiếng Việt độc lập, đầy đủ ngữ cảnh.
3. **Vietnamese Vector Search:** Nhúng câu hỏi bằng mô hình ngôn ngữ tiếng Việt (`keepitreal/vietnamese-sbert`) và truy xuất top tài liệu liên quan nhất qua `$vectorSearch` trên **MongoDB Atlas**.
4. **Sinh câu trả lời** bằng Claude hoặc Gemini dựa trên dữ liệu sản phẩm truy xuất được.

---

## 🔄 Kiến trúc luồng xử lý

```mermaid
flowchart TD
    Req["📩 POST /api/search (Lịch sử hội thoại)"] --> Validate["Kiểm tra & Chuẩn hoá dữ liệu (contracts.py)"]
    Validate --> Router{"🧭 Semantic Router (Cosine Similarity)"}

    Router -->|"Nhánh: chitchat"| DirectLLM["Claude hoặc Gemini"]
    DirectLLM --> Resp["📤 Phản hồi JSON (role: model)"]

    Router -->|"Nhánh: products"| Reflect["🪞 Query Reflection (Viết lại câu hỏi độc lập)"]
    Reflect --> Embed["🧬 SentenceTransformer (vietnamese-sbert)"]
    Embed --> Atlas[("🍃 MongoDB Atlas ($vectorSearch)")]
    Atlas --> CheckData{"Có dữ liệu phù hợp?"}

    CheckData -->|"Không tìm thấy"| Fallback["Trả lời thông báo chưa có sản phẩm phù hợp"]
    CheckData -->|"Tìm thấy sản phẩm"| Augment["📝 Ghép Prompt (Tên + Giá + Ưu đãi)"]
    Augment --> RAGLLM["Claude hoặc Gemini"]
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
├── seed_products.py             # Script nhúng vector và nạp sản phẩm mẫu vào MongoDB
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

<a id="cau-hinh"></a>

## ⚙️ Cấu hình biến môi trường

Sao chép tệp mẫu `.env.example` sang `.env`:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Chi tiết các biến trong `.env`:

| Biến môi trường | Mặc định | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `HOST` | `127.0.0.1` | Không | Địa chỉ lắng nghe của Flask server. |
| `PORT` | `5002` | Không | Cổng HTTP của dịch vụ RAG. |
| `CORS_ORIGIN` | `http://localhost:3000` | Không | Origin được phép gọi trực tiếp qua trình duyệt. |
| `MONGODB_URI` | *(trống)* | **Có** | Chuỗi kết nối MongoDB cục bộ hoặc Atlas. |
| `DB_NAME` | `protonx_ai` | **Có** | Tên cơ sở dữ liệu MongoDB. |
| `DB_COLLECTION` | `products` | **Có** | Tên collection lưu trữ tài liệu sản phẩm kèm vector. |
| `EMBEDDING_MODEL` | `keepitreal/vietnamese-sbert` | Không | Model HuggingFace dùng nhúng câu hỏi & tài liệu sản phẩm. |
| `RAG_PROVIDER` | `gemini` | Không | `gwai`, `anthropic` hoặc `gemini` để trả lời hội thoại và tư vấn. |
| `GWAI_API_KEY` | *(trống)* | Khi dùng `gwai` | Khóa UniversalAI. [Thiết lập gateway](../README.md#claude-qua-universalai-gateway). |
| `GWAI_MODEL` | `claude-opus-4-7` | Không | Tên model tại UniversalAI, có thể đổi sang `claude-sonnet-4-6`. |
| `ANTHROPIC_API_KEY` | *(trống)* | Khi dùng `anthropic` | Cấp biến từ vault cho Flask. Xem [thiết lập Claude](../README.md#cấu-hình-claude-từ-vault). |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | Không | Model cho Claude Messages API. |
| `GEMINI_KEY` | *(trống)* | Khi dùng Gemini | Dùng cho video và cho tư vấn khi `RAG_PROVIDER=gemini`. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Không | Tên model Gemini sử dụng cho hội thoại và tư vấn. |
| `RAG_ROUTER` | `openai` | Không | `local` dùng mô hình tiếng Việt và hai câu hỏi gần nhất cho truy vấn tiếp nối. `RAG_PROVIDER` quyết định model trả lời. |
| `OPEN_AI_KEY` | *(trống)* | Khi `RAG_ROUTER=openai` | Khóa OpenAI dùng để định tuyến và viết lại câu hỏi. |
| `OPEN_AI_EMBEDDING_MODEL` | `text-embedding-3-small` | Không | Model nhúng dùng để phân loại ý định trong Semantic Router. |
| `VECTOR_SEARCH_MODE` | `atlas` | Không | Dùng `local` cho tối đa 5.000 vector trong MongoDB cục bộ. |
| `HUB_STATE_MONGODB_URI` | *(trống)* | Không | URI kèm tên cơ sở dữ liệu dùng chung cho hạn mức. |
| `GEMINI_VIDEO_MODEL` | `gemini-omni-1.2-flash` | Không | Tạo video 3 giây với quyền Gemini phù hợp. |
| `VIDEO_PROVIDER` | `gemini` | Không | `storyboard` dựng video từ ảnh và giọng đọc. `gemini` tạo trực tiếp với Omni. |
| `GWAI_API_KEY` | *(trống)* | Khi dùng `gwai` hoặc `storyboard` | Cấp qua môi trường máy chủ hoặc bộ khởi chạy DPAPI. |
| `GWAI_IMAGE_MODEL` | `gpt-image-2.6-flare` | Không | Ba ảnh cho ba cảnh. |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-tts` | Không | Đọc toàn bộ lời bình trong một lần gọi. |
| `REFLECTION_MODEL` | `gpt-6-luna` | Không | Model dùng để viết lại câu hỏi độc lập từ lịch sử hội thoại. |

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

Bỏ qua bước này khi chạy `VECTOR_SEARCH_MODE=local`. Chế độ này tính cosine trên tối đa 5.000 vector lấy từ MongoDB.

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
  "service": "rag",
  "status": "ok"
}
```

Chỉ yêu cầu có khóa dịch vụ hợp lệ mới nhận được chi tiết. Quản trị viên có thể xem qua [trang tài khoản](../deploy/OPERATIONS.md).

- `configured: true` xác nhận các biến cần dùng cho cấu hình hiện tại đã được khai báo, bao gồm khóa dịch vụ nội bộ.
- `initialized: true` khi bộ ba Router, Reflection và RAG đã được nạp thành công.

### 2. Truy vấn hội thoại RAG — `POST /api/search`

Có thể gửi object gồm `history`, `collection` và `language` (`vi` hoặc `en`). Để trống `collection` để dùng catalog. Với kho tài liệu, dịch vụ kiểm tra quyền tra cứu theo phòng ban, dự án và quyền chia sẻ trước khi gọi mô hình. Kho chưa được phân quyền chỉ dành cho admin. Xem [cách phân quyền kho tri thức](../deploy/OPERATIONS.md#phân-quyền-kho-tri-thức).

API cũ vẫn nhận mảng lịch sử hội thoại theo định dạng `role` (`user` | `model`) và `parts` (tối đa 100 tin, mỗi phần văn bản tối đa 20.000 ký tự).

Chạy `npm run setup:auth` ở thư mục gốc khi thiết lập. Dùng `POST /api/rag/search` qua Next.js sau khi đăng nhập. Flask chỉ nhận yêu cầu tra cứu có khóa dịch vụ và mã người dùng do Next.js gửi. Giới hạn mặc định là 30 yêu cầu/phút/người, tùy chỉnh bằng `AI_REQUESTS_PER_MINUTE`.

```json
[{"role":"user","parts":[{"text":"Tư vấn điện thoại tầm 25 triệu"}]}]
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
| `401 Unauthorized` | Thiếu xác thực nội bộ. |
| `429 Too Many Requests` | Vượt hạn mức. |
| `400 Bad Request` | Payload không phải mảng hợp lệ, sai `role`, rỗng nội dung hoặc lượt cuối không phải từ `user`. |
| `503 Service Unavailable` | Thiếu biến môi trường bắt buộc trong `.env`. |
| `502 Bad Gateway` | Lỗi kết nối tới nhà cung cấp AI hoặc cấu hình Vector Search Index trên Atlas chưa sẵn sàng. |

---

## 🧪 Kiểm thử

Chạy bộ kiểm thử hợp đồng dữ liệu đầu vào (`tests/`):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```


## Phân vùng và video

`POST /api/segment-data` chạy SlimSAM cục bộ. `POST /api/video` nhận `prompt` dài 1–1000 ký tự và `language` là `vi` hoặc `en`, mặc định `vi`. Cả hai yêu cầu xác thực nội bộ và đi qua Next.js. [Chế độ dựng video](../README.md#dựng-video-có-lời-bình) trả `video` là MP4 mã hóa Base64, `narration` là ba câu và `captions` là WebVTT. Mỗi tiến trình nhận tối đa một lượt dựng đồng thời. Bộ dựng xóa thư mục tạm sau khi hoàn tất hoặc gặp lỗi. `GET /api/health` báo `video_provider` và `video_missing` riêng với RAG.
