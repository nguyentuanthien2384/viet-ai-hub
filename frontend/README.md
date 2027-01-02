<div align="center">

# 🎨 Viet AI Hub — Web Frontend

**Giao diện ứng dụng AI đa năng xây dựng với Next.js 15 App Router, React 19, TypeScript, Tailwind CSS & Hỗ trợ đa ngôn ngữ (i18n)**

[![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

[← Quay lại README chính](../README.md) •
[Kiến trúc giao diện](#-kiến-trúc--định-tuyến-proxy) •
[Các trang ứng dụng AI](#-danh-mục-trang-ứng-dụng-ai) •
[Cài đặt & Scripts](#-cài-đặt--lệnh-phát-triển) •
[Cấu hình](#cau-hinh) •
[Tuỳ biến UI/Theme](#-tuỳ-biến-giao-diện--đa-ngôn-ngữ)

</div>

---

Xem [cấu hình MongoDB, quyền quản trị và hạn mức](../README.md#cau-hinh) trước khi chạy [các bài kiểm thử trình duyệt](../README.md#kiem-thu).

Chạy `npm test` trong thư mục frontend để kiểm thử Vitest, `npm run analyze` để build và phân tích bundle, sau đó `npm run test:visual` để kiểm tra giao diện. Xem [kiểu TypeScript sinh từ OpenAPI](src/types/ai-demos/api.generated.d.ts) và [cấu hình ngân sách](.env.example).

## 🧭 Kiến trúc & Định tuyến Proxy

Ứng dụng `frontend` sử dụng **Next.js 15 App Router** kết hợp middleware đa ngôn ngữ (`[locale]`) và cơ chế **Route Handler có xác thực** tại `src/app/api/[service]/[...path]/route.ts` để chuyển tiếp toàn bộ yêu cầu API từ trình duyệt sang các dịch vụ nội bộ cùng origin:

```mermaid
flowchart LR
    UI["Giao diện React Client"] -->|"/api/backend/*"| NextProxy["Next.js Route Handler (:3000)"]
    UI -->|"/api/rag/*"| NextProxy
    NextProxy -->|"BACKEND_URL/*"| Backend["Express AI Backend (:5001)"]
    NextProxy -->|"RAG_URL/api/*"| RAG["Flask RAG Service (:5002)"]
```

Ưu điểm của kiến trúc này:
- **An toàn bảo mật:** Không cần nhúng bất kỳ khoá API nào của OpenAI hay Gemini vào mã nguồn trình duyệt.
- **Tránh lỗi CORS:** Trình duyệt chỉ gửi request cùng tên miền (`same-origin`) tới máy chủ Next.js.
- **Sẵn sàng đóng gói:** Đã cấu hình `output: 'standalone'` hỗ trợ triển khai Docker gọn nhẹ.

### Cấu trúc thư mục chính

```text
frontend/
├── public/                      # Tài nguyên tĩnh (ảnh, biểu tượng)
├── SvgIcons/                    # Nguồn file SVG gốc để sinh React Icon component
├── src/
│   ├── apiCalls/                # Các hàm gọi HTTP (axios) tới /api/backend/* và /api/rag/*
│   ├── app/
│   │   ├── [locale]/            # Các trang giao diện theo ngôn ngữ (AI, Dashboard, UI Kit...)
│   │   ├── api/                 # NextAuth route handlers
│   │   └── styles/              # Tailwind CSS & định kiểu toàn cục
│   ├── components/              # Hệ thống UI Components tái sử dụng (Card, Modal, Form, Nav...)
│   ├── config/
│   │   ├── pages.config.ts      # Khai báo cây đường dẫn & biểu tượng menu toàn ứng dụng
│   │   └── theme.config.ts      # Cấu hình bảng màu chủ đạo, chế độ Sáng/Tối (Dark Mode), cỡ chữ
│   ├── context/                 # React Context quản lý Theme, Auth & trạng thái giao diện
│   ├── locales/                 # Từ điển đa ngôn ngữ (vi, en)
│   ├── routes/                  # Định tuyến hiển thị Aside (Sidebar), Header và Footer
│   └── templates/               # Khung bố cục trang (Layouts, Headers, Asides, Footers)
├── i18nConfig.ts                # Cấu hình ngôn ngữ mặc định và danh sách locale
├── next.config.js               # Khai báo Định tuyến ngôn ngữ & cấu hình build Next.js
└── tailwind.config.ts           # Cấu hình hệ thống thiết kế Tailwind CSS
```

---

## 🤖 Danh mục trang ứng dụng AI

| Trang chức năng | Đường dẫn | Tích hợp dịch vụ | Trạng thái |
| :--- | :--- | :--- | :---: |
| **AI Dashboard** | `/ai/dashboard` | Trang tổng quan truy cập nhanh các công cụ AI | Đã tích hợp |
| **AI Chat Bot** | `/ai/chat/chat-bot` | Trò chuyện đa lượt qua `/api/backend/ai-demos/chat` | Đã tích hợp |
| **Chatbot with RAG** | `/ai/chat/rag-chat-bot` | Hỏi đáp Việt – Anh, quản lý tài liệu và trích dẫn qua `/api/rag/search` | Đã tích hợp |
| **Photo Editing** | `/ai/chat/photo` | Tạo ảnh từ prompt & tạo biến thể ảnh AI | Đã tích hợp |
| **Text to Speech** | `/ai/chat/text-to-speech` | Chuyển đổi văn bản sang âm thanh & nghe trực tiếp | Đã tích hợp |
| **Speech Recognition** | `/ai/chat/speech-recognition` | Thu âm từ micro trình duyệt & chuyển thành văn bản | Đã tích hợp |
| **Công cụ mở rộng** | `/ai/chat/code`, `lang-chain-chat`, `smart-hr`, `sketch-to-image`, `replace-object` | Gọi Express qua Next.js | Đã tích hợp |
| **Phân vùng ảnh** | `/ai/chat/segment-inpaint` | `/api/rag/segment-data` dùng SlimSAM, sửa vùng chọn qua UniversalAI hoặc OpenAI | Đã tích hợp |
| **Video** | `/ai/chat/video` | `/api/rag/video` dùng Gemini Omni | Cần quyền trên tài khoản |

Các công cụ đã tích hợp cần đăng nhập. Chạy `npm run setup:auth` và `npm run user:add -- tenban` từ gốc monorepo khi thiết lập lần đầu. Xem [hướng dẫn](../README.md).

---

## 🛠 Cài đặt & Lệnh phát triển

Yêu cầu **Node.js 22.24.0 trở lên**. Kiểm tra phiên bản bằng `node --version` trước khi cài đặt.

> [!NOTE]
> Thư mục `frontend/` đã có sẵn tệp `.npmrc` với cấu hình `legacy-peer-deps=true` để đảm bảo tính tương thích giữa React 19 và một số thư viện UI bổ trợ. Hãy chạy `npm ci` trực tiếp bên trong thư mục `frontend/`.

```powershell
Set-Location frontend

# 1. Cài đặt gói thư viện
npm ci

# 2. Tạo file cấu hình môi trường
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }

# 3. Khởi chạy máy chủ phát triển tại http://localhost:3000
npm run dev
```

### Danh sách npm scripts

| Lệnh | Chức năng |
| :--- | :--- |
| `npm run dev` | Chạy máy chủ phát triển Next.js với Hot Reload tại cổng `3000`. |
| `npm run build` | Biên dịch bản build tối ưu cho Production (chế độ `standalone`). |
| `npm start` | Khởi chạy máy chủ Production sau khi đã chạy `npm run build`. |
| `npm run typecheck` | Kiểm tra kiểu TypeScript. |
| `npm run lint` | Kiểm tra quy tắc mã nguồn theo cấu hình ESLint & TypeScript. |
| `npm run lint:fix` | Tự động sửa các lỗi ESLint có thể khắc phục tự động. |
| `npm run prettier:fix` | Chuẩn hoá định dạng mã nguồn và thứ tự class Tailwind bằng Prettier. |
| `npm run icon` | Sinh tự động các component TypeScript từ thư mục `SvgIcons/`. |

---

<a id="cau-hinh"></a>

## ⚙️ Cấu hình môi trường

Các biến hỗ trợ trong `frontend/.env.local`:

| Biến môi trường | Giá trị mặc định | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `BACKEND_URL` | `http://127.0.0.1:5001` | Không | Địa chỉ nội bộ của dịch vụ `backend` (không để dấu `/` ở cuối). |
| `RAG_URL` | `http://127.0.0.1:5002` | Không | Địa chỉ nội bộ của dịch vụ `rag-service` (không để dấu `/` ở cuối). |
| `NEXT_PUBLIC_CRISP_WEBSITE_ID` | *(trống)* | Không | ID tích hợp hộp chat hỗ trợ Crisp (để trống để tắt mặc định). |
| `NEXTAUTH_SECRET` | *(trống)* | Có | Khóa phiên NextAuth. |
| `HUB_SERVICE_TOKEN` | *(trống)* | Có | Khóa nội bộ dùng chung với Express và Flask. |
| `NEXTAUTH_URL` | `http://localhost:3000` | Bắt buộc khi triển khai | Origin chính xác dùng cho đăng nhập và đổi mật khẩu. |
| `HUB_AUTH_MONGODB_URI` | trống | Production | MongoDB riêng cho tài khoản, lịch sử, thư viện ảnh và âm thanh, mẫu và số liệu sử dụng. |
| `HUB_ADMIN_USERS` | trống | Tuỳ chọn | Danh sách tên tài khoản local được cấp quyền quản trị, cách nhau bằng dấu phẩy. |
| `OAUTH_ALLOWED_EMAILS` / `OAUTH_ALLOWED_DOMAINS` | trống | Khi bật OAuth | Cần ít nhất một danh sách hợp lệ. Xem [vận hành](../deploy/OPERATIONS.md). |

---

## 🎨 Tuỳ biến Giao diện & Đa ngôn ngữ

1. **Chủ đề & Chế độ Sáng/Tối (Dark Mode):**
   Chỉnh sửa màu chủ đạo (`themeColor`, `themeColorShade`), giao diện mặc định (`dark` / `light` / `system`) và kích thước phông chữ tại `src/config/theme.config.ts`.
2. **Bảng màu thành phần (Tailwind Palette):**
   Các màu nhấn hỗ trợ sẵn cho hệ thống UI (`zinc`, `red`, `amber`, `lime`, `emerald`, `sky`, `blue`, `violet`) được định nghĩa trong `src/types/colors.type.ts` và danh sách `safelist` của `tailwind.config.ts`.
3. **Thanh điều hướng (Sidebar / Header / Footer):**
   - Quản lý danh sách trang và biểu tượng tại `src/config/pages.config.ts`.
   - Tuỳ chỉnh ẩn/hiện Sidebar, Header hoặc Footer theo từng đường dẫn cụ thể tại `src/routes/asideRoutes.tsx`, `src/routes/headerRoutes.tsx` và `src/routes/footerRoutes.tsx`.
