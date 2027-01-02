# Changelog

## 1.2.0

Phát hành ngày 02/01/2027 với tag `v1.2.0`.

### Tính năng

- Lịch sử và thư viện riêng theo tài khoản, phản hồi SSE, quản lý nguồn tri thức và quyền truy cập theo nhóm. Xem [tổng quan tính năng](README.md#tinh-nang).
- Schema Zod, OpenAPI và client TypeScript cho 9 API Express. Kiểm tra sai lệch hợp đồng trong CI.
- Retry, circuit breaker và tùy chọn fallback hoặc cache cho hội thoại và Smart HR. Ngân sách theo tài khoản dùng phép cập nhật nguyên tử MongoDB.
- Hàng đợi riêng cho embedding và SlimSAM, tùy chọn CUDA, cache vector, số liệu warm model.
- Image RAG GPU riêng với PyTorch CUDA 11.8 cho Quadro M1200. Script phát hành kiểm tra phép tính CUDA trước khi triển khai và hỗ trợ rollback bản GPU.
- Kiểm thử Vitest, React Testing Library, axe và ảnh giao diện. Thêm phân tích bundle, pre-commit, staging, migration và rollback.

### Sửa lỗi

- Docker chờ MongoDB nhận kết nối qua mạng Compose trước khi chạy migration, tránh báo sẵn sàng quá sớm khi khởi tạo volume mới.

### Thay đổi cần lưu ý

- Bản production mặc định bỏ các trang demo CRM, biểu mẫu, dự án, UI, icon, tích hợp và bán hàng. Đặt `HUB_INCLUDE_TEMPLATES=1` khi build nếu cần.
- Các trang giao diện được render theo yêu cầu để CSP dùng nonce riêng. Không cache HTML dùng chung giữa người dùng.
- Payload thừa trường, tệp sai định dạng, mặt nạ sai kích thước và bản ghi âm trên 5 MiB bị từ chối. Kiểm tra lại client tùy chỉnh trước khi nâng cấp.
- Xem [quy trình nâng cấp](deploy/OPERATIONS.md) và [các bước kiểm thử trước khi phát hành](deploy/README.md#kiểm-thử-trước-khi-phát-hành).
