# Session — Oct 2, 2026: ERP Tenant Onboarding Automation

## Goal
Turn the manual "new ERP subdomain tenant" procedure (seen in a team screen-share video) into one script that asks for the details and does everything.

---

## 1. Source: screen-share video (Oct 1, 2026, 11:46 PM)
File: `C:\Users\rahul\Downloads\WhatsApp Video 2026-10-01 at 11.46.07 PM.mp4` (16 min, Google Meet — Prince, Sanjeev; steps from ChatGPT).
Onboarded **mahalaxmimobiles.dukaansarthi.com** (company `6919` in prod) on the **old server 31.97.207.15** (`srv913928`).
Recording started late — company signup and the DNS record happened before it.

### Manual procedure (as done in the video)
**Before the recording**
1. Company signs up via "Try Dukaansarthi" → creates the `user_front` row (`verification_required=1`, `accounting_type=0`).
2. Hostinger DNS: A record `<sub>` → server IP, TTL 300.
3. Domain shows `404 Not Found nginx` (nginx doesn't know the host yet).

**Server**
4. Back up `/etc/nginx/sites-available/java-enterprise.conf`.
5. Add the domain to `server_name` in **both** the port-80 block and the 443 block (shared list with sriramkirana, princestorenew, ubmegamart, …).
6. `nginx -t` (the "protocol options redefined" warnings are normal) → `systemctl reload nginx`.
7. Expand the shared cert: `certbot certonly --nginx --cert-name sriramkirana.dukaansarthi.com --expand -d <ALL existing> -d <new>` → answer `U`. Leaving out an existing domain **drops** it from the cert.
8. `nginx -t`, reload, `curl -I https://<domain>` → `302 /login`.
   - Same app on `127.0.0.1:9999`. Do NOT create a `webapps_<name>` folder or copy the ROOT.

**DB (`dukaansarthi_app`)**
9. `user_front` (company row): `verification_required` 1→0, `accounting_type` 0→3, check `mfa_verified=1`, `status=active`, `validity_days=365`, `domain_name` contains the subdomain.
10. `user_front_subscription`: insert `company_id`, `outlet_limit=2`, `user_limit=5`.
11. `company_setting`: copy the `allowTypesense` + `allowContactTypesense` rows from 6914 (value 0, branch_id/user_id = new company).

**Browser**
12. Login → "Let's Setup Your Business" → **State is required** (else the error "state value null") → dashboard loads.

`accounting_type`: 1=Decentralized, 2=HO-branch centralized & decentralised franchise, 3=Centralized (`Constant.java:293-295`).
`domain_name` format: comma list with a trailing comma, e.g. `localhost,app.dukaansarthi,<sub>.dukaansarthi.com,` (same as `UserRepository.appendDomainIfMissing`).

---

## 2. Script: `scripts/new_erp_tenant.sh`
Interactive bash script, run **on the server as root**. `--dry-run` shows the nginx diff, prints the certbot command and runs the DB part inside `ROLLBACK`.

Prompts: subdomain, base domain, company (id / username / email / phone), outlet/user limits, validity days, accounting type, source company for Typesense rows, DB host/port/name/user/password (blank password = `sudo -u postgres` peer auth), nginx config, anchor domain, cert name, server IP.

Steps:
1. Preflight (root, tools, DB connection, company lookup — requires `user_front_id = company_id`).
2. DNS check (`dig` must equal the server IP; aborts otherwise).
3. Summary → type `yes`.
4. Nginx: backup → Python edit adds the domain to every `server_name` list that contains the anchor, and copies the certbot `if ($host = anchor) {return 301 …}` redirect for the new domain → `nginx -t` (restores the backup on failure) → reload.
5. SSL: reads the current domains from `certbot certificates`, expands with all of them + the new one, then verifies.
6. DB, in one transaction: `user_front` update + domain append, subscription upsert, Typesense rows copied (idempotent).
7. `curl -I` check, prints the login URL and the nginx rollback command. Log: `/var/log/new_erp_tenant_*.log`.

Limitation (current version): it **does not create the company** — signup must be done first.

### Server values
| | Old server 31.97.207.15 (hands-off) | New server 72.61.242.55 |
|---|---|---|
| Nginx config | `/etc/nginx/sites-available/java-enterprise.conf` (shared) | `/etc/nginx/sites-available/erp-dev` |
| Anchor domain | `sriramkirana.dukaansarthi.com` | `erp-dev.dukaansarthi.com` |
| Cert name | `sriramkirana.dukaansarthi.com` | `erp-dev.dukaansarthi.com` |
| Backend | `127.0.0.1:9999` | `localhost:8080` |
| DB | `dukaansarthi_app` | `dukaansarthi_app_clone` (Tomcat `setenv.sh`: `-Dspring.datasource.url=…/dukaansarthi_app_clone`, user `dukaansarthi_user`) |
| PG auth | — | `postgres` = local peer only; TCP = scram |

### 72 server dry run (done)
Uploaded to `/root/new_erp_tenant.sh`. Dry run with `testtenant.dukaansarthi.com` + company 6914: all steps correct, DB rolled back, nothing changed.
Fix found and applied: the `erp-dev` port-80 block returns 404 for other hosts → the script now adds an `if ($host = <new>) { return 301 https://… }` line.

Notes:
- No wildcard DNS for `*.dukaansarthi.com` → each subdomain needs its own A record.
- Clone DB IDs differ from prod: `user_front_id` 6919 in the clone is an employee of 6887, not mahalaxmimobiles.
- Clone has no new test company yet (6915–6921 are all users of 6887/6914).

---

## 3. croodshrmsv2 (`C:\Users\rahul\Downloads\croodshrmsv2 (1)\croodshrmsv2`)
Croods' internal back-office "Croods HRMS / V-Connect": Spring Boot 2.6.7, Java 8, WAR, JSP + jQuery, PostgreSQL (`hrmsnew`), ~1,276 Java / 358 JSP files, last commit Dec 2023.
Modules: HR (attendance via COSEC, leave, salary, reimbursement, recruitment), CRM (enquiries, IndiaMART leads, quotations, sales), support (tickets, Jira, tasks, projects), office (meetings, VMS, assets), accounts, and **merchant admin** for the ERP.
Auth: form login (ADMIN/EMPLOYEE/HR) + JWT `/api/**` for mobile.
Merchant admin calls the ERP's `/admin/api/*` with headers `AgentName: VASY_HRMS` + `X-APIKEY` (validity, activate/deactivate, reports, barcodes, company settings, notices).
⚠ `application.properties` stores live secrets in plain text (AWS, Azure, SMTP, Jira, Interakt, JWT, v2 API key, COSEC) inside a git repo → rotate them if the repo ever leaves the company.

**Can it create a new login? No.**
- HRMS `/customer/create` = its own CRM customer.
- ERP `/admin/api/customer/create` (`AdminApiController.java:771`) only **updates an existing** `user_front` (`findById`, then copies fields over).

---

## 4. Path to full automation: ERP signup API
`POST /api/v1/signup` (`AuthenticationApiController.java:274`) → `ProfileServiceImpl.saveMerchantApi` (line 850) creates a **complete** company: `user_front` (company_id = own id, active, 365 days, owner role, username = mobile), report settings, default accounts, barcode settings, default company settings. It also sends an admin SMS, a customer activation SMS, and pushes the details to V-Connect.
- Header `api-key` (`Constant.API_KEY`) → must be an active row in `api_token` (`status != 1`, `is_deleted = 0`).
- Body: `name`, `domainName`, `ownerMobileNumber`, `firstName`, `lastName`, `businessTypeId`, `countryDialCodePrefix`, `referralCode`.
- Rejects an already-registered domain or mobile; rate-limited per IP.
- `domain_name` set to `sandbox.vasyerp.in,app.${base.domain},<domain>,`.
- Password is random and **not returned** → set it after creation (bcrypt; `python3 bcrypt` + `htpasswd` are available on 72).
- Permitted without a session in Spring Security (`MultiHttpSecurityConfig.java:311`).

### Open items
- [ ] `curl -X POST http://localhost:8080/api/v1/signup` on 72 returned **404** → check the context path / the real URL (maybe via nginx `https://erp-dev.dukaansarthi.com/api/v1/signup`).
- [ ] Get a valid `api-key` from the user (Claude must not read tokens from the DB — the user provides it at the script prompt).
- [ ] Add a signup step to the script: call the API → set a known password → continue with the existing steps.
- [ ] Real end-to-end test on 72: needs a test subdomain + Hostinger A record → `72.61.242.55` and a test mobile number (a real SMS is sent).
- [ ] Optional: replace the raw `user_front` SQL with admin API calls (`/updateValidityDays/{id}`, `updateDomainName`) where possible.

## Files
- `scripts/new_erp_tenant.sh` — new
- `markdown/session_oct2_2026_erp_tenant_onboarding.md` — this file
- On the 72 server: `/root/new_erp_tenant.sh` (copy, dry-run only)
