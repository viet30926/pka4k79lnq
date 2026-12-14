<div align="center">

# 📝 Hệ thống đăng ký phúc khảo trực tuyến 12A4

**Trường THPT Lương Ngọc Quyến · Lớp 12A4**

Học sinh đăng ký phúc khảo trên điện thoại · Giáo viên xác minh và xuất Excel theo đúng mẫu của trường

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![D1](https://img.shields.io/badge/Database-D1-0B5FFF)
![R2](https://img.shields.io/badge/Storage-R2-0B5FFF)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

🌐 **https://pka4lnq.eu.cc**

</div>

---

## 📚 Mục lục

1. [Hệ thống làm được gì?](#-hệ-thống-làm-được-gì)
2. [Triển khai lên Cloudflare qua GitHub](#-triển-khai-lên-cloudflare-qua-github)
3. [Lần đầu sử dụng](#-lần-đầu-sử-dụng)
4. [Quy trình sử dụng hằng ngày](#-quy-trình-sử-dụng-hằng-ngày)
5. [Cập nhật website về sau](#-cập-nhật-website-về-sau)
6. [Gặp lỗi? Xem ở đây](#-gặp-lỗi-xem-ở-đây)
7. [Trang kiểm thử hệ thống (quản trị viên)](#-trang-kiểm-thử-hệ-thống-quản-trị-viên)
8. [Bảo mật](#-bảo-mật)
9. [Dành cho lập trình viên](#-dành-cho-lập-trình-viên)

---

## ✨ Hệ thống làm được gì?

| Vai trò | Việc có thể làm |
| --- | --- |
| 🎓 **Học sinh** | Đăng nhập, nhập SBD của kì thi, chọn môn, nhập điểm đã công bố, chọn chuyển khoản (kèm ảnh minh chứng) hoặc tiền mặt, theo dõi trạng thái, sửa và gửi lại khi bị yêu cầu bổ sung |
| 👩‍🏫 **Giáo viên** | Nhập danh sách học sinh (CSV/XLSX), tạo đợt phúc khảo, xác minh / yêu cầu bổ sung / từ chối, **xuất Excel đúng mẫu gốc** |
| 🛡️ **Quản trị viên** | Mọi quyền của giáo viên, cộng với quản lý tài khoản giáo viên, nhật ký hoạt động và trang kiểm thử hệ thống |

**Điểm nổi bật**

- 🔢 **SBD do học sinh tự nhập** cho từng kì thi (giáo viên không cần có sẵn SBD của cả trường).
- 🔑 **Tên đăng nhập `hs1`, `hs2`, …** xếp theo bảng chữ cái của *tên* (trùng tên mới xét tên đệm, rồi họ). Mật khẩu ngẫu nhiên, chỉ hiện một lần.
- 📊 **Xuất Excel từ file mẫu gốc của trường**, chỉ gồm các yêu cầu đã xác minh.
- ⏰ **Hạn đăng ký tính theo giờ máy chủ**, không dựa vào đồng hồ của học sinh.
- 🔒 Ảnh chuyển khoản được lưu **riêng tư** trên R2, chỉ người có quyền mới xem được.
- 🧪 **Dữ liệu demo tách biệt** để thử và quay video hướng dẫn mà không đụng đến dữ liệu thật.
- 📱 Giao diện tiếng Việt, dùng tốt trên điện thoại.

---

## 🚀 Triển khai lên Cloudflare qua GitHub

> Chỉ cần làm **một lần**, hoàn toàn trên trình duyệt, **không cần gõ lệnh**. Sau đó, mỗi lần mã nguồn trên GitHub thay đổi, Cloudflare sẽ tự build, cập nhật cơ sở dữ liệu và deploy.

### Trước khi bắt đầu

- Một tài khoản [Cloudflare](https://dash.cloudflare.com) (gói miễn phí là đủ để chạy thử).
- Mã nguồn này đã nằm trong một repository GitHub của bạn.
- Tên miền `pka4lnq.eu.cc` đã được thêm vào Cloudflare (nếu muốn dùng tên miền riêng). Chưa có thì bỏ qua bước 6, website vẫn chạy ở địa chỉ `*.workers.dev`.

> ⚠️ Tên Worker trong file `wrangler.jsonc` là **`pka4lnq`**. Khi tạo dự án trên Cloudflare, tên phải **giống hệt** như vậy.

### Bước 1 · Tạo cơ sở dữ liệu D1

1. Vào **Storage & databases → D1 SQL database → Create database**.
2. Đặt tên **`pka4lnq-db`**, bấm **Create**.
3. Sao chép **Database ID** (dạng `8b09de0d-3d92-…`).
4. Trên GitHub, mở file **`wrangler.jsonc`**, thay giá trị `database_id` bằng ID vừa sao chép rồi **Commit**.

> ✅ Nếu `wrangler.jsonc` đã có đúng ID của bạn thì bỏ qua bước 4.

### Bước 2 · Tạo kho ảnh R2

1. Vào **Storage & databases → R2 object storage → Create bucket**.
2. Đặt tên **`pka4lnq-uploads`**.
3. **Giữ nguyên chế độ riêng tư.** Không bật *Public access*, *r2.dev* hay tên miền công khai cho bucket này, vì đây là nơi lưu ảnh chuyển khoản của học sinh.

### Bước 3 · Kết nối GitHub (Workers Builds)

1. Vào **Compute → Workers & Pages → Create application → Import a repository** (chọn **Workers**, không chọn Pages).
2. Cấp quyền cho GitHub và chọn repository của bạn.
3. Điền như sau:

| Ô | Giá trị |
| --- | --- |
| **Project / Worker name** | `pka4lnq` |
| **Production branch** | nhánh chính của bạn (thường là `main`) |
| **Build command** | `npm run build` |
| **Deploy command** | `npm run deploy:cloudflare` |
| **Root directory** | `/` |

4. Bấm **Save and Deploy**.

> ℹ️ Lệnh deploy sẽ tự **cập nhật cơ sở dữ liệu trước**, rồi mới đưa bản mới lên. Nếu cập nhật dữ liệu lỗi, bản cũ vẫn được giữ nguyên.

> 🌿 **Nhánh chính không tên là `main`?** Vào **Settings → Variables and Secrets** của dự án build, thêm biến build **`PRODUCTION_BRANCH`** với đúng tên nhánh. Nếu không, script bảo vệ sẽ từ chối deploy.

### Bước 4 · Tắt build cho nhánh phụ

Vào Worker → **Settings → Builds → Branch control** và **tắt “Builds for non-production branches”**.
Lý do: bản build thử của nhánh phụ sẽ dùng chung cơ sở dữ liệu và kho ảnh thật.

### Bước 5 · Đặt mã thiết lập quản trị viên

Vào Worker → **Settings → Variables and Secrets → Add** và tạo **Secret**:

| Tên | Giá trị |
| --- | --- |
| `SETUP_TOKEN` | một chuỗi ngẫu nhiên thật dài (ví dụ 32 ký tự trở lên) |

Mã này chỉ dùng **một lần** để tạo quản trị viên đầu tiên, hãy tự ghi lại ở nơi an toàn.

### Bước 6 · Gắn tên miền (không bắt buộc)

Worker → **Settings → Domains & Routes → Add → Custom domain** → nhập `pka4lnq.eu.cc`.
(Mục `routes` trong `wrangler.jsonc` cũng đã khai báo tên miền này; tên miền phải thuộc tài khoản Cloudflare của bạn.)

### Bước 7 · Kiểm tra bản deploy

Vào tab **Deployments** (hoặc **Builds**) của Worker, đợi trạng thái thành công, rồi mở website.

```text
GitHub (main) ──push──▶ Cloudflare Workers Builds
                              │
                              ├─ 1. npm run build            (biên dịch giao diện + API)
                              ├─ 2. áp dụng migration lên D1 (cập nhật cấu trúc dữ liệu)
                              └─ 3. wrangler deploy          (đưa bản mới lên mạng)
```

---

## 🧭 Lần đầu sử dụng

1. Mở **`https://<tên-miền-của-bạn>/setup`**.
2. Nhập **mã `SETUP_TOKEN`**, tên đăng nhập, họ tên và mật khẩu cho quản trị viên.
3. Đăng nhập. Trang `/setup` **tự khóa vĩnh viễn** sau khi đã có quản trị viên (bạn có thể xóa secret `SETUP_TOKEN` cho gọn).
4. Vào **Quản trị → Kiểm thử hệ thống → Chạy kiểm tra** để chắc chắn mọi thứ đều xanh. ✅

---

## 🔄 Quy trình sử dụng hằng ngày

```text
Quản trị viên ──▶ tạo tài khoản Giáo viên
Giáo viên ──▶ nhập danh sách học sinh ──▶ phát tài khoản (hs1, hs2…)
Giáo viên ──▶ tạo đợt phúc khảo ──▶ bấm "Mở đăng ký"
Học sinh ──▶ đăng nhập ──▶ đăng ký phúc khảo (nhập SBD, môn, điểm, thanh toán)
Giáo viên ──▶ xác minh / yêu cầu bổ sung / từ chối
Giáo viên ──▶ Xuất Excel (chỉ các yêu cầu đã xác minh)
```

### 1 · Tạo tài khoản giáo viên *(quản trị viên)*
**Tài khoản nhân sự → Thêm tài khoản.** Mật khẩu ban đầu chỉ hiện một lần; giáo viên phải đổi ở lần đăng nhập đầu.

### 2 · Nhập danh sách học sinh *(giáo viên)*
- Vào **Học sinh → Nhập từ CSV/XLSX**. Tệp chỉ cần hai cột: **`Họ và tên`**, **`Lớp`** (không cần SBD).
- Hệ thống hiển thị bản xem trước đã sắp theo bảng chữ cái, báo lỗi trùng họ tên, rồi tạo tài khoản và tải về **file tài khoản** (`Họ và tên · Lớp · Tên đăng nhập · Mật khẩu`).
- Tên đăng nhập là `hs1`, `hs2`, … theo thứ tự bảng chữ cái của tên.
- ⚠️ **Mật khẩu chỉ hiện một lần.** Hãy lưu file trước khi đóng cửa sổ. Quên thì dùng nút **Đặt lại mật khẩu**.

> 💡 Nên nhập **cả lớp trong một lần** để số thứ tự đúng bảng chữ cái. Học sinh thêm sau sẽ nhận số kế tiếp (tên đăng nhập đã cấp không bao giờ bị đổi).

### 3 · Tạo đợt phúc khảo *(giáo viên)*
**Đợt phúc khảo → Tạo đợt:** tên đợt, năm học, hạn đăng ký, lệ phí, ngân hàng / số tài khoản / ảnh QR, các môn nhận phúc khảo. Sau đó bấm **Mở đăng ký**.

### 4 · Học sinh đăng ký
Đăng nhập → **Đăng ký phúc khảo**:

- **SBD của kì này** (3–20 chữ hoặc số). Không được trùng với học sinh khác trong cùng kì; đã dùng SBD nào thì các môn sau của kì đó giữ nguyên SBD ấy.
- Chọn **môn**, nhập **điểm đã công bố** (dùng dấu phẩy, ví dụ `7,5`), chọn **phần thi** phúc khảo.
- **Chuyển khoản**: tải ảnh minh chứng (JPG/PNG/WebP, tối đa 5 MB). **Tiền mặt**: không cần ảnh.

### 5 · Xác minh *(giáo viên)*
Vào **Xác minh đăng ký**, mở từng yêu cầu để xem chi tiết và ảnh minh chứng, rồi chọn:

| Thao tác | Kết quả |
| --- | --- |
| ✅ **Xác minh** | Yêu cầu được đưa vào file Excel |
| ✏️ **Yêu cầu bổ sung** | Học sinh thấy ghi chú, sửa và gửi lại |
| ❌ **Từ chối** | Kèm lý do; có thể **Mở lại** sau |

### 6 · Xuất Excel *(giáo viên)*
**Xuất Excel** → chọn đợt → tải file `DS_PHUC_KHAO_12A4_<ĐỢT>_<NĂM-HỌC>.xlsx`, tạo từ **mẫu gốc của trường** và chỉ có các yêu cầu **đã xác minh**.

---

## 🔁 Cập nhật website về sau

1. Thay đổi mã nguồn trên GitHub (hoặc merge Pull Request vào nhánh chính).
2. Cloudflare **tự động** build và deploy; cấu trúc dữ liệu mới (migration) được áp dụng trước.
3. Theo dõi tiến trình ở Worker → **Deployments / Builds**.
4. Sau khi deploy xong, vào **Kiểm thử hệ thống → Chạy kiểm tra** để xác nhận.

> 🛟 Cần quay lại bản trước? Worker → **Deployments → chọn bản cũ → Rollback**. (Dữ liệu trong D1 không bị đổi khi rollback.)

---

## 🛠️ Gặp lỗi? Xem ở đây

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Build báo `REPLACE_WITH_D1_DATABASE_ID` | Chưa điền ID cơ sở dữ liệu | Làm **Bước 1**, mục 4 |
| Build báo *Branch … is not main* | Nhánh chính của bạn không tên `main` | Thêm biến build `PRODUCTION_BRANCH` (xem Bước 3) |
| Deploy báo *Worker name mismatch* | Tên dự án khác `pka4lnq` | Đổi tên dự án hoặc sửa `name` trong `wrangler.jsonc` cho khớp |
| Mở `/setup` báo “chưa cấu hình mã thiết lập” | Chưa tạo secret `SETUP_TOKEN` | Làm **Bước 5**, rồi tải lại trang |
| `/setup` báo “Hệ thống đã được thiết lập” | Đã có quản trị viên | Đăng nhập bình thường; quên mật khẩu thì xem câu hỏi bên dưới |
| Đăng nhập chậm hoặc lỗi trên gói **Free** | Giới hạn CPU 10 ms của gói miễn phí | Dùng gói **Workers Paid** hoặc thêm biến `PBKDF2_ITERATIONS` nhỏ hơn (ví dụ `50000`) |
| Nhập danh sách lớn bị lỗi giữa chừng | Cùng nguyên nhân giới hạn CPU | Chia nhỏ tệp, hoặc dùng gói Paid |
| “Bạn đã thử đăng nhập quá nhiều lần” | Gõ sai mật khẩu nhiều lần | Đợi 15 phút, hoặc giáo viên **Đặt lại mật khẩu** |
| Học sinh không thấy đợt nào để đăng ký | Đợt chưa mở, đã quá hạn hoặc đã đóng | Kiểm tra trạng thái và hạn trong **Đợt phúc khảo** |
| Ảnh minh chứng không hiện | Bucket R2 sai tên hoặc chưa gắn | Kiểm tra `pka4lnq-uploads` và chạy **Kiểm thử hệ thống** |

**Quên mật khẩu quản trị viên?** Quản trị viên khác có thể đặt lại ở *Tài khoản nhân sự*. Nếu chỉ có một quản trị viên, cần xóa thủ công người dùng đó trong D1 (Cloudflare → D1 → *Console*) để mở lại `/setup`.

---

## 🧪 Trang kiểm thử hệ thống (quản trị viên)

Đường dẫn: **Quản trị → Kiểm thử hệ thống** (`/system-test`).

- **Kiểm tra sức khỏe:** thử đọc/ghi D1, ghi/đọc/xóa R2, kiểm tra cấu trúc dữ liệu, các đợt đang mở, giờ máy chủ.
- **Dữ liệu demo:** tạo đợt **(DEMO)** cùng 6 học sinh `demo1…demo6` (dùng chung một mật khẩu hiện một lần) và các yêu cầu mẫu ở nhiều trạng thái, để bạn **tự thử cả quy trình hoặc quay video hướng dẫn**.
  - Dữ liệu demo **không** xuất hiện trong danh sách học sinh, thống kê, danh sách yêu cầu chung hay file Excel của đợt thật.
  - Học sinh thật không nhìn thấy đợt demo, và ngược lại.
  - **Tạo lại** để quay lại từ đầu; **Xóa** để dọn sạch (kể cả ảnh demo).
- **Cơ chế hoạt động** và **kịch bản quay video** được tóm tắt ngay trên trang.

> 💡 Khi đăng nhập thử bằng tài khoản demo, hãy dùng **cửa sổ ẩn danh** để không bị đăng xuất khỏi tài khoản quản trị.

---

## 🔐 Bảo mật

- Mật khẩu băm bằng **PBKDF2-SHA256** (WebCrypto). Mật khẩu ban đầu ngẫu nhiên, buộc đổi ở lần đăng nhập đầu.
- Phiên đăng nhập: cookie `HttpOnly` + `Secure` + `SameSite=Strict`; máy chủ chỉ lưu **mã băm** của token.
- Chống CSRF (token riêng cho từng phiên + kiểm tra nguồn gốc), giới hạn số lần đăng nhập sai.
- Ảnh minh chứng nằm trong R2 **riêng tư**, chỉ tải qua API có kiểm tra quyền; tệp tải lên được kiểm tra nội dung thật (JPG/PNG/WebP, ≤ 5 MB).
- Hạn đăng ký kiểm tra bằng **giờ máy chủ**; học sinh chỉ xem được dữ liệu của chính mình.
- Mọi thao tác quan trọng được ghi vào **Nhật ký hoạt động**.
- Tiêu đề bảo mật (CSP, HSTS, X-Frame-Options…) được thiết lập trong `public/_headers`.

---

## 👩‍💻 Dành cho lập trình viên

<details>
<summary><b>Cấu trúc thư mục</b></summary>

| Thư mục / tệp | Vai trò |
| --- | --- |
| `worker/` | API Hono (`/api/*`): đăng nhập, học sinh, đợt, yêu cầu, quản trị, ảnh R2 |
| `src/` | Giao diện React (học sinh / giáo viên / quản trị) |
| `shared/` | Hằng số, schema Zod, xử lý điểm, giờ, sắp xếp tên tiếng Việt dùng chung |
| `migrations/` | Migration D1 (chỉ thêm, tự áp dụng khi deploy) |
| `public/templates/review-template.xlsx` | Mẫu Excel gốc của trường |
| `scripts/deploy-cloudflare.mjs` | Lệnh deploy: kiểm tra cấu hình → áp migration → deploy |
| `tests/` | Vitest: API (D1/R2 cục bộ thật), đơn vị, xuất Excel |

</details>

<details>
<summary><b>Chạy trên máy cá nhân</b></summary>

```bash
npm ci
cp .env.example .dev.vars               # secret cục bộ (không commit)
npx wrangler d1 migrations apply DB --local
npm run dev                             # Vite + workerd cục bộ (D1/R2 cục bộ)
```

Kiểm tra trước khi đẩy mã:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

</details>

<details>
<summary><b>Biến môi trường và bindings</b></summary>

| Tên | Loại | Bắt buộc | Mô tả |
| --- | --- | --- | --- |
| `DB` | D1 binding | ✅ | Cơ sở dữ liệu ứng dụng (`pka4lnq-db`) |
| `UPLOADS` | R2 binding | ✅ | Ảnh minh chứng / QR (`pka4lnq-uploads`, riêng tư) |
| `SETUP_TOKEN` | secret | lần đầu | Cho phép tạo quản trị viên đầu tiên |
| `BUSINESS_TIMEZONE` | var | không | Mặc định `Asia/Ho_Chi_Minh` (giờ nhập hạn đăng ký là UTC+7) |
| `PBKDF2_ITERATIONS` | var | không | 10 000–100 000 (mặc định 100 000); hạ xuống nếu gặp giới hạn CPU gói Free. Hash cũ vẫn xác thực được |
| `PRODUCTION_BRANCH` | biến build | không | Tên nhánh production nếu không phải `main` |

</details>

<details>
<summary><b>Quy tắc dữ liệu đáng chú ý</b></summary>

- **SBD** lưu theo từng yêu cầu (`review_requests.exam_number`), duy nhất trong một đợt (yêu cầu bị từ chối nhả SBD), cố định theo học sinh trong đợt; sửa SBD khi gửi lại sẽ cập nhật mọi yêu cầu của học sinh trong đợt đó.
- **Điểm** lưu dạng chữ với dấu phẩy (`7,5`), 0–10, tối đa 2 chữ số thập phân.
- **Tên đăng nhập** `hs<N>`: N = số lớn nhất đã cấp + 1; khi nhập hàng loạt, danh sách được sắp theo tên tiếng Việt trước khi cấp số.
- **Dữ liệu demo** gắn cờ `is_demo` (migration `0004`) và bị loại khỏi mọi thống kê, danh sách và file xuất của dữ liệu thật.
- Đăng nhập chỉ đếm **lần sai** để cả lớp dùng chung một IP của trường không bị khóa.

</details>

---

<div align="center">

Làm bằng ❤️ cho lớp 12A4 · THPT Lương Ngọc Quyến

</div>
