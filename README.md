# Hệ thống đăng ký phúc khảo trực tuyến 12A4

Trường THPT Lương Ngọc Quyến · Lớp 12A4 · https://pka4lnq.eu.cc

Cloudflare Workers (Hono) + D1 + R2, frontend React/Vite/Tailwind phục vụ qua Workers Assets. Giao diện hoàn toàn bằng tiếng Việt.

## Architecture

| Path | Purpose |
| --- | --- |
| `worker/` | Hono API (`/api/*`): auth, students, periods, requests, R2 proof streaming |
| `src/` | React SPA (student / teacher / admin) |
| `shared/` | Constants, Zod schemas, score + time helpers used by both sides |
| `migrations/` | D1 SQL migrations (additive; applied automatically on deploy) |
| `public/templates/review-template.xlsx` | Original school Excel template used for export |
| `tests/` | Vitest: API (real D1/R2 via local workerd), unit, Excel export |

Key decisions: PBKDF2-SHA256 (WebCrypto, 100k iterations) password hashing; session tokens stored only as SHA-256 hashes; `__Host-sid` HttpOnly/Secure/SameSite=Strict cookie; per-session CSRF token header + Origin check; D1-backed rate limiting; payment proofs only reachable through an authorized Worker endpoint (private R2, content-sniffed uploads ≤ 5 MB); deadlines enforced with server time; Excel is generated in the teacher's browser from the original template with ExcelJS.

## Cloudflare setup (one time, in the dashboard)

Worker name in `wrangler.jsonc` is **`pka4lnq`** — the Worker in Cloudflare must have exactly this name.

1. **D1** — Storage & Databases → D1 → *Create database* named `pka4lnq-db`. Copy its **Database ID** and replace `REPLACE_WITH_D1_DATABASE_ID` in `wrangler.jsonc` (commit to `main`). The deploy script refuses to run until this is done.
2. **R2** — R2 → *Create bucket* named `pka4lnq-uploads`. Keep **Public access disabled** (do not enable r2.dev or a custom domain on the bucket).
3. **Workers Builds** — Workers & Pages → *Create* → import the GitHub repository, then:
   - Production branch: `main`
   - Build command: `npm run build`
   - Deploy command: `npm run deploy:cloudflare`
   - Root directory: `/`
4. **Secret** — Worker → Settings → Variables and Secrets → add secret **`SETUP_TOKEN`** (a long random string). Only needed to create the first administrator.
5. **Custom domain** — Worker → Settings → Domains & Routes → add `pka4lnq.eu.cc` (the `routes` entry in `wrangler.jsonc` also declares it; the zone must be on your Cloudflare account).
6. **Previews** — Worker → Settings → Builds → *Branch control*: **disable "Builds for non-production branches"**. Preview builds would otherwise share the production D1/R2 bindings. (The deploy script additionally refuses to run when `WORKERS_CI_BRANCH` ≠ `main`.)

Then open `https://pka4lnq.eu.cc/setup`, enter `SETUP_TOKEN` and create the administrator. The setup endpoint is permanently disabled once an administrator exists; you may delete the secret afterwards.

Bindings: D1 → `DB`, R2 → `UPLOADS`. Variables: `BUSINESS_TIMEZONE=Asia/Ho_Chi_Minh` (informational; deadlines are stored as absolute UTC instants and entered in Vietnam time, UTC+7).

## Usage flow

1. Admin creates teacher accounts (*Tài khoản nhân sự*); teachers change password on first login.
2. Teacher imports students (CSV/XLSX with `Họ và tên, Lớp`; no SBD needed), previews, then downloads the one-time credentials spreadsheet (`Họ và tên, Lớp, Tên đăng nhập, Mật khẩu`). Usernames are `hs<N>` (hs1, hs2…), numbered in Vietnamese alphabetical order of the given name (then middle name, then surname) within each import; students added later get the next number. Passwords are shown only once.
   Students type their own SBD (exam number) in each registration, because it changes with every exam. It must be unique per period (rejected requests free it up) and stays fixed for a student within a period.
3. Teacher creates a period (subjects, fee, bank details, optional QR), then clicks **Mở đăng ký**.
4. Students log in, register subjects, upload proof for bank transfers.
5. Teachers verify / request update / reject / reopen; **Xuất Excel** produces `DS_PHUC_KHAO_12A4_<PERIOD>_<YEAR>.xlsx` from the original template (verified rows only).

> Bulk account creation hashes passwords in batches of 5 per request to stay within Worker CPU limits. On the Workers Free plan CPU time per request is small; if imports fail with CPU-limit errors, import smaller files or use Workers Paid.

## Development

```bash
npm ci
cp .env.example .dev.vars   # local secrets (not committed)
npm run dev                 # Vite + local workerd with local D1/R2
npx wrangler d1 migrations apply DB --local
npm run typecheck && npm run lint && npm test && npm run build
```

## Environment

| Name | Kind | Required | Description |
| --- | --- | --- | --- |
| `SETUP_TOKEN` | secret | first run only | Authorizes the one-time administrator bootstrap |
| `BUSINESS_TIMEZONE` | var | no | Defaults to `Asia/Ho_Chi_Minh` |
| `DB` | D1 binding | yes | Application database |
| `UPLOADS` | R2 binding | yes | Private payment proofs / QR images |


## Optional tuning

- `PBKDF2_ITERATIONS` (var, 10000–100000, default 100000): password-hash cost. On the Workers **Free** plan (10 ms CPU) a login may exceed the limit; use the Workers Paid plan or lower this value. Existing hashes keep verifying (the cost is stored in each hash).
- Login throttling counts only failed attempts (per IP, per user+IP, per user), so a whole class can sign in from one school IP.

## Admin system test (`/system-test`, ADMIN only)

- **Health check**: D1 read/write, R2 write/read/delete, migration level, open periods, server time.
- **Demo sandbox**: creates an `(DEMO)` period, accounts `demo1…demo6` (shared random password shown once) and sample requests in several statuses, for exploring the flow and recording tutorial videos. Demo data is flagged `is_demo` (migration 0004): it is excluded from the student list, statistics and combined request list, real students cannot see the demo period (and demo students cannot see real ones). "Tạo lại" resets it; "Xóa" removes it including its R2 files.
