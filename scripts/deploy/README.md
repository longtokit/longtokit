# Deploy LongToKit lên Vercel bằng script

Dùng khi deploy lên **một tài khoản Vercel khác**, không nối với GitHub `longtokit`. Code được tải thẳng từ thư mục trên máy lên Vercel bằng Vercel CLI, nên tài khoản Vercel không cần quyền gì trên GitHub.

Kết quả: một project trên Vercel phục vụ cả 3 tên miền (xem `../../../docs/deploy/README.md`).

| Tên miền | Nội dung |
|---|---|
| `longtokit.xyz` | Trang giới thiệu |
| `app.longtokit.xyz` | App |
| `api.longtokit.xyz` | API cho agent |

## 0. Cần có

- Node.js 20 trở lên (`node -v`) và `npm`.
- File `.env` hoặc `.env.local` ở thư mục `longtokit-on-sol-n-evm` (như khi chạy local).
- Quyền sửa DNS của `longtokit.xyz`.
- Một tài khoản Vercel (Hobby đủ cho hackathon; Pro khi thu phí x402 mainnet, xem `docs/deploy`).

## 1. Cấu hình tài khoản Vercel (một lần)

1. Đăng nhập **tài khoản Vercel bạn muốn deploy** trên trình duyệt.
2. Vào https://vercel.com/account/tokens, bấm **Create Token**. Chọn đúng scope: tài khoản cá nhân, hoặc team nếu project nằm trong team. Đặt hạn dùng, rồi chép token.
3. Tạo file cấu hình từ mẫu:
   ```bash
   cd longtokit-on-sol-n-evm
   cp scripts/deploy/env.deploy.example scripts/deploy/.env.deploy
   ```
   Mở `scripts/deploy/.env.deploy` và điền:
   ```
   VERCEL_TOKEN=<token vừa tạo>
   VERCEL_SCOPE=            # slug của team, để trống nếu là tài khoản cá nhân
   VERCEL_PROJECT=longtokit
   ROOT_DOMAIN=longtokit.xyz
   ```
   File này **không bao giờ** được commit (`.gitignore` có `.env.*`) hay tải lên Vercel (`.vercelignore` có `scripts/deploy/.env.deploy`).

Vì script luôn gửi kèm token này, nó không bị lẫn với tài khoản Vercel nào khác đang đăng nhập trên máy.

## 2. Deploy một lệnh

```bash
bash scripts/deploy/deploy.sh all
```

Script chạy lần lượt:

| Bước | Lệnh riêng | Làm gì |
|---|---|---|
| `check` | `deploy.sh check` | Kiểm tra Node ≥ 20, quét khoá bí mật, typecheck, chạy test. Bỏ qua test: `SKIP_TESTS=1` |
| `whoami` | `deploy.sh whoami` | In tên tài khoản Vercel và hỏi xác nhận trước khi làm gì. Bỏ câu hỏi: `YES=1` |
| `link` | `deploy.sh link` | Tạo hoặc nối project `longtokit` trong tài khoản đó, ghi vào `.vercel/project.json` |
| `env` | `deploy.sh env` | Đẩy biến môi trường từ `.env.local` / `.env` lên Vercel bằng `scripts/vercel-env.sh`, **không in giá trị**. Khoá ví không bao giờ bị đẩy. Đặt thêm `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_LANDING_URL` |
| `domains` | `deploy.sh domains` | Gắn `longtokit.xyz`, `www.`, `app.`, `api.` vào project, rồi in các bản ghi DNS cần đặt |
| `deploy` | `deploy.sh deploy` | `vercel deploy --prod`: tải mã nguồn lên và build trên Vercel. Build trên máy rồi mới tải lên: `PREBUILT=1` |
| `verify` | `deploy.sh verify` | Gọi thử 7 địa chỉ (landing, link cũ chuyển hướng, app, API, Rug Radar, agent card, skill.md) |

Lần sau chỉ cần cập nhật code: `bash scripts/deploy/deploy.sh deploy`, hoặc `YES=1 bash scripts/deploy/deploy.sh deploy` để khỏi bị hỏi.

## 3. DNS

Đặt ở nơi bạn mua `longtokit.xyz`. Vercel hiện đúng giá trị tại Project → Settings → Domains.

| Loại | Tên | Giá trị |
|---|---|---|
| A | `@` | `76.76.21.21` |
| CNAME | `www` | `cname.vercel-dns.com` |
| CNAME | `app` | `cname.vercel-dns.com` |
| CNAME | `api` | `cname.vercel-dns.com` |

**Quan trọng:** `app.longtokit.xyz` đang gắn với project ở tài khoản Vercel cũ. Một tên miền chỉ thuộc một tài khoản tại một thời điểm, nên trước khi chạy bước `domains`:
- vào tài khoản cũ, Project → Settings → Domains, **Remove** `app.longtokit.xyz` (và `longtokit.xyz` nếu đã gắn);
- hoặc khi tài khoản mới yêu cầu, thêm bản ghi **TXT `_vercel`** mà Vercel đưa ra để chứng minh tên miền là của bạn.

Trong vài phút chuyển, `app.longtokit.xyz` có thể không truy cập được.

## 4. Sau lần deploy đầu

1. **Lưu trữ (bắt buộc):** Vercel → Project → Storage → **Upstash for Redis** → Connect, chọn gói Free. Sau đó deploy lại (`deploy.sh deploy`). Không có Redis thì batch, bảng xếp hạng và phiên đăng nhập mất sau mỗi lần deploy.
2. **Batch 4 giờ một lần:** gói Hobby chỉ cho cron chạy ngày một lần. Vào repo GitHub `longtokit/longtokit` → Settings → Secrets → Actions, đặt:
   - `LONGTOKIT_URL` = `https://app.longtokit.xyz`
   - `CRON_SECRET` = giá trị `CRON_SECRET` trong `.env.local` (script tự tạo nếu chưa có).

   Workflow `radar-batch.yml` gọi vào app qua HTTPS, nên **không cần** nối GitHub với tài khoản Vercel.
3. **Telegram** (nếu dùng): `node scripts/telegram-webhook.mjs` để trỏ webhook về `https://app.longtokit.xyz`.
4. **Kiểm tra lại:** `bash scripts/deploy/deploy.sh verify`.

## 5. Lỗi thường gặp

| Lỗi | Cách sửa |
|---|---|
| `not signed in` | Kiểm tra `VERCEL_TOKEN` trong `scripts/deploy/.env.deploy`, hoặc token đã hết hạn |
| `whoami` ra sai tài khoản | Token tạo nhầm tài khoản; tạo lại token khi đang đăng nhập đúng tài khoản |
| `link` nối vào project của tài khoản cũ | Xoá thư mục `.vercel` rồi chạy lại `deploy.sh link` |
| `domains`: `not added` | Tên miền còn gắn ở tài khoản cũ (mục 3), hoặc đã gắn rồi (không sao) |
| Build lỗi trên Vercel | Chạy `npm run build` trên máy để xem lỗi; hoặc thử `PREBUILT=1` |
| `verify` báo 404 hay lỗi mạng ngay sau deploy | DNS chưa cập nhật; đợi vài phút rồi chạy lại `verify` |
| Trang vẫn hiện địa chỉ cũ | Biến `NEXT_PUBLIC_*` được đưa vào lúc build: chạy `deploy.sh env` rồi `deploy.sh deploy` |

## 6. An toàn

- Token Vercel có quyền deploy và đọc biến môi trường của tài khoản đó. Đặt hạn dùng và thu hồi khi không cần nữa.
- `scripts/vercel-env.sh` **không đẩy** `AGENT_PRIVATE_KEY`, `SOLANA_AGENT_PRIVATE_KEY`, `CHAINLINK_AGENT_PRIVATE_KEY` hay khoá CRE. Ví nhận tiền (`X402_*_PAY_TO`) chỉ là địa chỉ công khai.
- `.vercelignore` loại `.env*` (trừ `.env.example`), `.data`, `_to_delete`, `*.zip`, `node_modules`, `.git` và `scripts/deploy/.env.deploy` khỏi bản tải lên.
