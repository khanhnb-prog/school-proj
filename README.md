# Hóa học THCS – Học tập tương tác

Website tĩnh hỗ trợ học Hóa học THCS theo Chương trình GDPT 2018, gồm bốn mô-đun tương tác: cân bằng phương trình, phòng thí nghiệm ảo 2D, chuỗi phản ứng và quest/bảng xếp hạng.

Toàn bộ dự án viết bằng **HTML5, CSS3 và JavaScript thuần (ES6+)**: không framework, không thư viện ngoài, không bước build, không phụ thuộc mạng. Chỉ cần một trình duyệt hiện đại là chạy được.

## Tính năng

### 1. Cân bằng phương trình hóa học
- Nhập phương trình dạng ASCII (`CaCO3 + HCl -> CaCl2 + CO2 + H2O`); hệ số đã gõ sẽ được bỏ qua và tính lại.
- Phân tích công thức có ngoặc lồng nhau như `Fe2(SO4)3`.
- Lập ma trận bảo toàn nguyên tố, giải bằng **khử Gauss-Jordan trên phân số tối giản**, trả về bộ hệ số nguyên dương nhỏ nhất.
- Hiển thị từng bước giải theo từng nguyên tố để người học đọc hiểu thuật toán.
- Từ chối phương trình mà một nguyên tố chỉ xuất hiện ở một vế, hoặc phương trình có nhiều phản ứng độc lập (không có nghiệm dương duy nhất).

### 2. Phòng thí nghiệm ảo 2D
- Chọn hai hóa chất từ danh sách; ứng dụng đối chiếu với dữ liệu phản ứng và mô tả hiện tượng.
- Vẽ cảnh thí nghiệm trên HTML5 Canvas: cốc, màu dung dịch, kết tủa, bọt khí, hiệu ứng tỏa nhiệt.
- Hiệu ứng suy ra hoàn toàn từ dữ liệu JSON (trạng thái, màu sắc, từ khóa hiện tượng/điều kiện), không hard-code thêm kiến thức hóa học.
- Có thông báo khi hai chất đã chọn không phản ứng với nhau.

### 3. Chinh phục chuỗi phản ứng
- Sinh sơ đồ chuyển hóa từ `chains[]`; các chất ở giữa và điều kiện trên từng mũi tên là ô cần điền.
- Chấp nhận công thức đơn lẻ hoặc cả phương trình (`->`, `=`, `→`), kiểm tra theo thứ tự: có sản phẩm → có chất phản ứng → cùng tập nguyên tố → cân bằng nguyên tử.
- So khớp điều kiện theo cụm từ, bỏ dấu tiếng Việt, mở rộng từ đồng nghĩa và phát hiện mâu thuẫn nhiệt độ.
- Phân loại mỗi lỗi vào đúng ba nhóm: `Sai công thức hóa học`, `Thiếu/sai điều kiện phản ứng`, `Viết đúng chất nhưng chưa cân bằng`.
- Lưu lịch sử làm bài vào `localStorage`, tổng hợp bảng thống kê lỗi và xuất CSV.

### 4. Quest và bảng xếp hạng
- Danh sách nhiệm vụ kèm điểm thưởng; trạng thái hoàn thành được lưu lại.
- Chế độ khách hoặc liên kết Gmail (nhập email, chạy offline; kiến trúc sẵn sàng nối OAuth/Firebase sau này).
- Bảng xếp hạng sắp xếp theo điểm, lọc theo loại nhiệm vụ.

## Chạy dự án

Cần phục vụ qua HTTP vì ứng dụng dùng `fetch()` để đọc `data/*.json` (chạy trực tiếp bằng `file://` sẽ bị chặn):

```bash
python3 -m http.server 8000
```

Sau đó mở <http://localhost:8000/>. Không cần cài đặt gì thêm và không cần kết nối Internet.

## Cấu trúc thư mục

```
.
├── index.html              # Giao diện chính, 4 tab ARIA
├── css/style.css           # Toàn bộ giao diện, biến màu, responsive
├── data/
│   ├── chemicals.json      # Danh mục hóa chất
│   └── reactions.json      # Phản ứng và chuỗi phản ứng
├── js/
│   ├── parser.js           # parseFormula(): đếm nguyên tử, hỗ trợ ngoặc lồng
│   ├── balancer.js         # balanceEquation(): ma trận + Gauss-Jordan
│   ├── virtual_lab.js      # Mô phỏng thí nghiệm trên Canvas
│   ├── chain_quiz.js       # Sơ đồ chuỗi, chấm điểm, thống kê, xuất CSV
│   ├── quest.js            # Quest, tài khoản, bảng xếp hạng
│   └── main.js             # Điều hướng tab và khởi tạo các mô-đun
├── opencode/skills/        # Quy tắc phát triển của dự án
├── Các phụ lục/            # Hồ sơ, biểu mẫu và poster dự thi
└── AGENTS.md               # Hướng dẫn làm việc trong kho mã
```

Thứ tự nạp script trong `index.html` có ý nghĩa: `parser.js` → `balancer.js` → `virtual_lab.js` → `chain_quiz.js` → `quest.js` → `main.js`.

## Định dạng dữ liệu

`data/chemicals.json`

```json
{
  "chemicals": [
    { "code": "CH01", "formula": "CaCO3", "name": "Canxi cacbonat (đá vôi)",
      "state": "rắn", "color": "trắng", "molarMass": 100, "category": "muối" }
  ]
}
```

`data/reactions.json`

```json
{
  "reactions": [
    { "id": "rx-01", "equation": "CaCO3 -> CaO + CO2",
      "condition": "Nung ở nhiệt độ cao",
      "phenomenon": "Đá vôi phân hủy, khí CO2 thoát ra.",
      "type": "Phân hủy" }
  ],
  "chains": [
    { "id": "chain-01", "title": "Vòng chuyển hóa của canxi", "description": "...",
      "steps": [
        { "from": "CaCO3", "to": "CaO", "reactionId": "rx-01", "condition": "Nhiệt độ cao" }
      ] }
  ]
}
```

- Phương trình lưu dạng ASCII, dùng `->`; chỉ số dưới được render trong giao diện.
- `reactionId` trong `chains[].steps` phải trỏ tới một `id` có thật trong `reactions[]`.
- Dữ liệu mẫu cố ý nhỏ; muốn thêm phản ứng hay chuỗi thì bổ sung vào JSON, không viết thêm nhánh xử lý trong JavaScript.

## Kiểm tra nhanh

Không có build, lint hay bộ test tự động. Các kiểm tra tối thiểu:

```bash
node --check js/parser.js
node --check js/balancer.js
node --check js/virtual_lab.js
node --check js/chain_quiz.js
node --check js/quest.js
node --check js/main.js
python3 -m json.tool data/chemicals.json
python3 -m json.tool data/reactions.json
```

Kiểm tra giao diện ở độ rộng máy tính và khoảng 360px; thanh tab cuộn ngang trên màn hình hẹp, trang không được tràn ngang ở khoảng 390px.

## Dữ liệu lưu trên trình duyệt

| Khóa `localStorage` | Nội dung |
| --- | --- |
| `hoaHocThcs.chuoiPhanUng.v1` | Lịch sử làm chuỗi phản ứng (tối đa 80 lượt) |
| `hoaHocThcs.quest.v1` | Tài khoản và trạng thái nhiệm vụ |
| `hoaHocThcs.leaderboard.v1` | Bảng xếp hạng |

Xóa dữ liệu trình duyệt sẽ xóa toàn bộ tiến độ.

## Ràng buộc của dự án

- Chạy hoàn toàn offline; không CDN, không webfont, không thư viện ngoài.
- Toàn bộ chữ hiển thị bằng tiếng Việt; dùng font hệ thống.
- Ẩn danh: không đưa tên học sinh, tên trường hay logo nhà trường vào giao diện, tài nguyên, metadata hay chú thích.
- Ưu tiên vòng lặp `for`/`if` rõ ràng, hàm nhỏ một nhiệm vụ, chú thích tiếng Việt cho các thuật toán then chốt (phân tích công thức, Gauss-Jordan).
- Không tự thêm dữ kiện hóa học; phần dữ liệu do người học tự biên soạn và kiểm chứng.

## Tài liệu nội bộ

- `AGENTS.md` – tổng quan kiến trúc và ghi chú kỹ thuật từng mô-đun.
- `opencode/skills/khkt-chem-web/SKILL.md` – quy tắc phát triển, phong cách mã nguồn và yêu cầu nhật ký Phụ lục 7.
- `Các phụ lục/` – biểu mẫu, kế hoạch nghiên cứu và poster phục vụ dự thi.
