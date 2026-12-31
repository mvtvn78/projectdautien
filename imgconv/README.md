# imgconv

CLI chuyển đổi ảnh hàng loạt trong một thư mục, dùng [sharp](https://sharp.pixelplumbing.com/) (libvips).

| Định dạng đích | Ảnh được chọn |
|---|---|
| `--to webp` | `.png`, `.jpg`, `.jpeg` |
| `--to avif` | `.png`, `.jpg`, `.jpeg` |
| `--to png` | `.webp`, `.avif` |

## Cài đặt

Cần Node.js 20.9 trở lên.

```
cd imgconv
npm install
```

## Ví dụ

Chạy từ thư mục gốc của repo:

```
node imgconv/bin/imgconv.js Images --to webp
node imgconv/bin/imgconv.js Images --to avif --quality 60 --log verbose
node imgconv/bin/imgconv.js Images --to webp --out dist/images
node imgconv/bin/imgconv.js dist/images --to png --out dist/png
```

## Tùy chọn

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `--to` | bắt buộc | `webp`, `avif` hoặc `png` |
| `--out <dir>` | cạnh ảnh gốc | Nơi lưu, giữ cấu trúc thư mục con |
| `--quality <1-100>` | webp 80, avif 50 | Không dùng với png |
| `--no-recursive` | có duyệt thư mục con | Chỉ xét thư mục đầu vào |
| `--overwrite` | tắt | Ghi đè file đích đã có |
| `--jobs <1-4>` | 4 | Số ảnh chạy song song |
| `--log` | `normal` | `quiet`: tổng kết, lỗi và cảnh báo; `normal`: thêm thanh tiến độ; `verbose`: thêm chi tiết từng ảnh |

## Cần biết

- Ảnh nguồn không bị sửa hay xóa. File đích đã có thì được bỏ qua và không tính vào %.
- Cẩn thận với `--to png --overwrite`: nếu `a.png` gốc nằm cạnh `a.webp`, nó sẽ bị ghi đè. Dùng `--out` để tránh.
- `a.png` và `a.jpg` cùng thư mục sẽ thành `a.png.webp` và `a.jpg.webp`.
- Ảnh được xoay sẵn theo EXIF; metadata khác không được giữ lại.
- WebP động chuyển sang PNG chỉ lấy khung đầu.
- Mã thoát: `0` thành công, `1` có ảnh thất bại, `2` sai tham số.

## Test

```
npm test
```
