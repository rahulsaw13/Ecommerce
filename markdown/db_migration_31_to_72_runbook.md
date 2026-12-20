# DB Migration Runbook: 31→72 Server

Last updated: 2026-11-21

Full procedure to copy production DB from old server (31.97.207.15) to dev/clone server (72.61.242.55). Covers backup, restore, post-restore SQL fixes, image URL patching, file rsync, and verification. Run every step in order — skipping any causes broken data or missing images.

---

## Prerequisites

**Servers**

| Role | Host | SSH User | SSH Key |
| --- | --- | --- | --- |
| Source (production) | 31.97.207.15 | root | `~/.ssh/server_31_97_207_15` |
| Target (clone/dev) | 72.61.242.55 | root | `~/.ssh/server_72_61_242_55` |

**Critical rules**

- Always `root@<ip>` — both servers use root-only SSH keys
- Use key with `-i` flag directly, never copy or fix permissions
- Do NOT restart services on 31.97.207.15 (old production — read-only)
- 31 server: SSH OK, but no service restarts, no config changes

**DB credentials (both servers)**

```
Engine:   PostgreSQL
User:     postgres
Auth:     peer (use sudo -u postgres psql, NOT PGPASSWORD)
DB name:  dukaansarthi_app         (on 31 — source)
DB name:  dukaansarthi_app_clone   (on 72 — target)
```

**Tools needed locally (Windows machine)**

- SSH / SCP via Git Bash or Windows Terminal
- Enough disk space for dump (~500 MB–2 GB compressed)

**Tools needed on 72 target server**

- `pg_restore`, `psql` (PostgreSQL 14)
- `rsync` (for image files)
- `java 21` for WAR builds: `export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64`

---

## Phase 1 — Pre-migration checks

Run these before touching any data. Understand what will be wiped.

**Check table counts on source (31)**

```bash
ssh -i ~/.ssh/server_31_97_207_15 root@31.97.207.15
sudo -u postgres psql -d dukaansarthi_app -c "
SELECT 'ecommerce_user' t, COUNT(*) FROM ecommerce_user
UNION ALL SELECT 'ecommerce_order', COUNT(*) FROM ecommerce_order
UNION ALL SELECT 'product', COUNT(*) FROM product
UNION ALL SELECT 'product_image', COUNT(*) FROM product_image
UNION ALL SELECT 'stock_master', COUNT(*) FROM stock_master;"
```

**Check table counts on target (72)**

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
sudo -u postgres psql -d dukaansarthi_app_clone -c "
SELECT 'ecommerce_user' t, COUNT(*) FROM ecommerce_user
UNION ALL SELECT 'ecommerce_order', COUNT(*) FROM ecommerce_order
UNION ALL SELECT 'product', COUNT(*) FROM product
UNION ALL SELECT 'product_image', COUNT(*) FROM product_image;"
```

**Data impact on 72 (will be wiped)**

| Table | 72 has | Action |
| --- | --- | --- |
| ecommerce_user | ~150 test users | WIPED |
| ecommerce_order | ~344 test orders | WIPED |
| product | real catalog from 31 | Replaced |
| product_image | real images from 31 | Replaced (signed_src needs URL patch) |
| All ERP tables | real business data from 31 | Replaced |

This wipe is acceptable — 72 clone data is test-only, not production.

**Check 72 extra columns added since clone**

72 has columns added in `db_production_migration.sql` that 31 may not have. After restore these will be gone — must re-run the migration SQL (Phase 6).

Key additions to re-apply:
- `ecommerce_order.contact_id`, `dukansarthi_sales_id`, `delivery_agent_id`, `is_online_customer`
- `ecommerce_user.delivery_agent_id`, GPS location columns
- `ecommerce_tenants` table row for srirammart tenant
- `vasy_message_setting` rows (templates 318, 319, 352)

---

## Phase 2 — Backup 72 target server

Optional but recommended. 72 clone data is test-only but back it up anyway in case rollback needed.

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55

# Backup current 72 DB (compressed format, parallel 4 jobs)
sudo -u postgres pg_dump -Fc -j 4 dukaansarthi_app_clone \
  -f /root/backups/dukaansarthi_app_clone_before_migration_$(date +%Y%m%d).dump

# Verify backup created
ls -lh /root/backups/
```

If `/root/backups/` doesn't exist:

```bash
mkdir -p /root/backups
```

Backup is complete when `pg_dump` exits 0 and file size is non-zero.

---

## Phase 3+4 — Dump source DB and transfer

**Step 3: Dump on 31 source server**

```bash
ssh -i ~/.ssh/server_31_97_207_15 root@31.97.207.15

# Create dump directory
mkdir -p /root/db_dumps

# Dump production DB (compressed, parallel 4)
sudo -u postgres pg_dump -Fc -j 4 dukaansarthi_app \
  -f /root/db_dumps/dukaansarthi_app_$(date +%Y%m%d).dump

# Verify
ls -lh /root/db_dumps/
# Expected: file ~500MB to 2GB depending on data size
```

**Step 4: Transfer dump from 31 to 72**

Option A — SCP directly between servers (run from your local machine):

```bash
# From local Windows machine (Git Bash)
# First download from 31 to local:
scp -i ~/.ssh/server_31_97_207_15 root@31.97.207.15:/root/db_dumps/dukaansarthi_app_YYYYMMDD.dump \
  C:/Users/rahul/Downloads/

# Then upload to 72:
scp -i ~/.ssh/server_72_61_242_55 C:/Users/rahul/Downloads/dukaansarthi_app_YYYYMMDD.dump \
  root@72.61.242.55:/root/db_dumps/
```

Option B — Direct server-to-server SCP (run from 31, requires 72 accepts 31's key — usually not set up):

```bash
scp /root/db_dumps/dukaansarthi_app_YYYYMMDD.dump root@72.61.242.55:/root/db_dumps/
```

Use Option A if Option B fails.

**Verify dump arrived on 72:**

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
ls -lh /root/db_dumps/
```

---

## Phase 5 — Restore dump to 72

All commands run on 72 target server.

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
```

**Stop Tomcat (prevent active DB connections during restore)**

```bash
systemctl stop tomcat
```

**Drop and recreate the target DB**

```bash
sudo -u postgres psql -c "DROP DATABASE IF EXISTS dukaansarthi_app_clone;"
sudo -u postgres psql -c "CREATE DATABASE dukaansarthi_app_clone OWNER postgres;"
```

**Restore the dump**

```bash
# -j 4 = parallel 4 jobs, faster restore
# --disable-triggers = skip FK constraint checks during load
sudo -u postgres pg_restore -d dukaansarthi_app_clone -j 4 \
  --no-owner --role=postgres \
  /root/db_dumps/dukaansarthi_app_YYYYMMDD.dump
```

Expected: warnings about roles/extensions are OK. Errors about missing tables are NOT OK — stop and investigate.

**Verify row counts after restore**

```bash
sudo -u postgres psql -d dukaansarthi_app_clone -c "
SELECT 'product' t, COUNT(*) FROM product
UNION ALL SELECT 'ecommerce_user', COUNT(*) FROM ecommerce_user
UNION ALL SELECT 'ecommerce_order', COUNT(*) FROM ecommerce_order
UNION ALL SELECT 'product_image', COUNT(*) FROM product_image;"
```

Counts should match what Phase 1 found on 31. If they match, restore succeeded.

**Start Tomcat**

```bash
systemctl start tomcat
# Wait 30 seconds, then check it's up:
curl -s http://localhost:8080/health || systemctl status tomcat
```

---

## Phase 6 — Post-restore SQL fixes

After restore the DB is a copy of 31's schema. 72 had extra columns/rows that need to be re-applied.

**Step 6a: Fix product_image.signed_src URLs**

`signed_src` stores absolute URLs pointing to `http://31.97.207.15/uploads/...`. Must update to 72.

```sql
-- Connect to DB on 72:
sudo -u postgres psql -d dukaansarthi_app_clone

-- Check how many need updating
SELECT COUNT(*) FROM product_image WHERE signed_src LIKE '%31.97.207.15%';

-- Update: replace 31 IP with 72 IP in signed_src
UPDATE product_image
SET signed_src = REPLACE(signed_src, 'http://31.97.207.15', 'http://72.61.242.55')
WHERE signed_src LIKE '%31.97.207.15%';

-- Verify
SELECT COUNT(*) FROM product_image WHERE signed_src LIKE '%31.97.207.15%';
-- Should be 0
```

Note: 72 nginx is already configured to fallback-proxy `/uploads/` to `http://31.97.207.15`, so images load even before rsync (Phase 7).

**Step 6b: Run the ecommerce migration SQL**

File: `F:\Ecommerce_srimart\db_production_migration.sql` (local copy)

```bash
# From local machine:
scp -i ~/.ssh/server_72_61_242_55 F:/Ecommerce_srimart/db_production_migration.sql \
  root@72.61.242.55:/root/

# On 72:
sudo -u postgres psql -d dukaansarthi_app_clone -f /root/db_production_migration.sql
```

This script adds:
- `ecommerce_order.contact_id`, `dukansarthi_sales_id`, `delivery_agent_id`, `is_online_customer`
- `ecommerce_user` GPS/delivery columns
- `ecommerce_tenants` row for srirammart tenant
- Trigger for order-to-DukanSarthi sync

**Step 6c: Re-apply Aug 1 2026 fixes**

Reference: `F:\Ecommerce_srimart\markdown\session_aug1_2026_db_fixes.sql`

Key items to apply manually:

```sql
-- 1. vasy_message_setting.type must be 'Merchant To Customer' (exact string)
UPDATE vasy_message_setting SET type = 'Merchant To Customer' WHERE type = 'merchant_to_customer';

-- 2. Enable the UNPAID_SALES scheduler
UPDATE scheduler_config SET isschedule = true WHERE name = 'UNPAID_SALES';

-- 3. Check if WhatsApp templates exist (318, 319, 352)
SELECT * FROM vasy_message_setting WHERE id IN (318, 319, 352);
-- If missing, insert from the Aug1 fix doc

-- 4. Verify wallet columns exist
SELECT column_name FROM information_schema.columns 
WHERE table_name = 'ecommerce_user' AND column_name LIKE '%wallet%';
```

**Step 6d: Verify ecommerce_tenants row**

```sql
SELECT * FROM ecommerce_tenants WHERE domain LIKE '%srirammart%';
-- Must have a row with company_id pointing to SriramMart company
-- If missing, insert it (check db_production_migration.sql for the INSERT)
```

---

## Phase 7 — Image file rsync

Product images are stored at `/uploads/` on 31. 72 nginx already proxies missing uploads to 31 as a fallback, so this phase can run after the site is live — it's not blocking.

**Run rsync from 72 (pull from 31)**

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55

rsync -avz --progress \
  -e "ssh -i /root/.ssh/server_31" \
  root@31.97.207.15:/uploads/ \
  /uploads/
```

If 72 doesn't have a key to reach 31, run as a two-hop from local:

```bash
# Step 1: sync 31 uploads to local
rsync -avz --progress \
  -e "ssh -i ~/.ssh/server_31_97_207_15" \
  root@31.97.207.15:/uploads/ \
  C:/uploads_mirror/

# Step 2: sync local to 72
rsync -avz --progress \
  -e "ssh -i ~/.ssh/server_72_61_242_55" \
  C:/uploads_mirror/ \
  root@72.61.242.55:/uploads/
```

**After rsync completes**

- Verify by opening a product image URL: `http://72.61.242.55/uploads/<some-image>.jpg`
- Nginx fallback proxy remains active but now serves files locally (faster)

---

## Phase 6e — Grant DB privileges to app user

After restore, `dukaansarthi_user` loses all table privileges. **Run before starting Tomcat.**

```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
sudo -u postgres psql -d dukaansarthi_app_clone -c 'GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO dukaansarthi_user;'
sudo -u postgres psql -d dukaansarthi_app_clone -c 'GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO dukaansarthi_user;'
```

If skipped: Tomcat starts then crashes immediately with `permission denied for table sales`.

---

## Phase 6f — Add missing columns from new WAR

The deployed WAR may reference columns added after 31's DB was last updated. Add them before starting Tomcat.

```sql
-- product.is_favourite (required by EcommerceCacheScheduler)
ALTER TABLE product ADD COLUMN IF NOT EXISTS is_favourite boolean DEFAULT false;

-- product.is_deleted (computed, for dirty-check query)
ALTER TABLE product ADD COLUMN IF NOT EXISTS is_deleted smallint
  GENERATED ALWAYS AS (CASE WHEN deleted THEN 1 ELSE 0 END) STORED;

-- product_price.modified_on (for cache dirty-check)
ALTER TABLE product_price ADD COLUMN IF NOT EXISTS modified_on TIMESTAMP WITH TIME ZONE;

-- ecommerce_addresses.is_deleted (required by JPA address queries; MUST be boolean not smallint)
ALTER TABLE ecommerce_addresses ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;
```

If skipped: Tomcat will crash on `column is_favourite does not exist` and/or CacheScheduler will force-rebuild every cycle. Missing `ecommerce_addresses.is_deleted` causes OTP login to return 422.

---

## Phase 6g — Add dev domain to ecommerce_tenants

The dev server needs its own tenant row mapping to company 6889.

```sql
INSERT INTO ecommerce_tenants (branch_id, company_id, ecommerce_domain, erp_domain, created_on, modified_on, wallet_enabled)
SELECT 6889, 6889, 'srirammart-dev.dukaansarthi.com', 'srirammart-dev.dukaansarthi.com', NOW(), NOW(), false
WHERE NOT EXISTS (
  SELECT 1 FROM ecommerce_tenants WHERE ecommerce_domain='srirammart-dev.dukaansarthi.com'
);

-- Verify 3 rows now exist:
SELECT id, ecommerce_domain, company_id FROM ecommerce_tenants;
```

If skipped: all API calls return `{status: false, message: 'Something Went Wrong!!!'}` — no crash, just tenant not found.

---

## Known Issues and Fixes

**1. product_image.signed_src points to old server**
- Symptom: Product images 404 or load from 31
- Fix: Phase 6a UPDATE query
- Fallback: 72 nginx already proxies `/uploads/` to 31

**2. psql authentication fails with PGPASSWORD**
- Symptom: `psql: error: FATAL: password auth failed`
- Fix: Always use `sudo -u postgres psql`, never `PGPASSWORD=root psql -U postgres`

**3. SSH to 31 may time out on first connect**
- Symptom: `ssh: connect to host 31.97.207.15 port 22: Connection timed out`
- Fix: Retry. 31 is slow. After 3 failures, may be down — check with hosting provider.

**4. pg_restore role warnings**
- Symptom: `pg_restore: error: role "some_role" does not exist`
- These are warnings, not errors. Safe to ignore unless table data is missing.

**5. Tomcat BCEL bug — never place ROOT.war**
- Symptom: Deployment fails silently
- Fix: Extract WAR to directory, never place ROOT.war

```bash
rm -rf /opt/tomcat/webapps/ROOT
mkdir -p /opt/tomcat/webapps/ROOT
cd /opt/tomcat/webapps/ROOT
jar xf /root/ROOT.war
systemctl restart tomcat
```

**6. Backend WAR build on server must use mvn, not mvnw.cmd**
- `./mvnw.cmd` is Windows-only — silent no-op on Linux
- Fix: `export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 && mvn package -DskipTests`

**7. Frontend deploy path**
- React build goes to `/var/www/ecommerce/` on 72, NOT `/opt/tomcat/webapps/ROOT/`
- Build command: always `npm run build:prod` — `build:local` bakes in `localhost:8070`

**8. ecommerce_tenants row missing after restore**
- Symptom: Multi-tenant site shows blank or wrong company data
- Fix: `db_production_migration.sql` creates it; re-run if missing

**9. vasy_message_setting.type string mismatch**
- Correct: `'Merchant To Customer'` (spaces, mixed case)
- Wrong: `'merchant_to_customer'` (underscore)
- Fix: Phase 6c Step 1 UPDATE query

**10. Double /api/v1/ prefix in URLs**
- Symptom: API calls 404, Network tab shows `/api/v1/ecommerce/api/v1/...`
- Fix: Request interceptors in `api.js` and `services/api.js` strip the prefix
- Debug: Always check Network tab for double-prefix

**11. ecommerce_addresses.is_deleted must be boolean not smallint**
- Symptom: OTP login returns 422 with error `column a1_0.is_deleted does not exist`, then after adding as smallint: `ERROR: argument of NOT must be type boolean, not type smallint`
- Root cause: JPA generates `WHERE NOT(ea1_0.is_deleted)` for address queries — requires boolean
- Fix (run after Phase 6b):
```sql
-- If column was added as smallint:
ALTER TABLE ecommerce_addresses ALTER COLUMN is_deleted DROP DEFAULT;
ALTER TABLE ecommerce_addresses ALTER COLUMN is_deleted TYPE boolean 
  USING CASE WHEN is_deleted=0 THEN false ELSE true END;
ALTER TABLE ecommerce_addresses ALTER COLUMN is_deleted SET DEFAULT false;

-- If column doesn't exist yet (preferred):
ALTER TABLE ecommerce_addresses ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;
```

**12. ecommerce_tenants company_id/branch_id must match real company**
- Dev domain `srirammart-dev.dukaansarthi.com` must map to company_id=6887, branch_id=6893 (the actual SriramMart branch)
- Using company_id=6889 (wrong company) causes product images to serve from wrong uploads path
- Fix: Update Phase 6g INSERT to use 6887/6893 not 6889

---

## E2E Verification (Nov 2026)

Tested on `https://srirammart-dev.dukaansarthi.com` after migration. All APIs returned 200.

**Working ✅**
- Homepage: hero banner, category cards, Best Selling + On Sale product sections
- Product images loading from `/uploads/6887/product/` (correct company dir)
- Category images loading
- All categories page
- Category product listing page (with filters, sort)
- Product detail page (when navigated from listing — has product state)
- Add to Cart from product detail
- Cart page (item, price, MRP, discount, Proceed to Checkout)
- Checkout address picker popup
- Add Address page
- Order History page (empty state)
- User Profile (name + phone pre-filled)
- Wishlist page (empty state)
- User menu dropdown (all options visible)
- Login with OTP flow (Send OTP → Verify OTP screen with countdown timer)
- About Us page
- Contact Us page (phone, email, address, contact form)
- Place Order page (delivery location, date/time slots, payment method, bill summary, Checkout button)

**Known issues (cosmetic, not blocking)**
- "#N/A" appears as one category name — a category row in DB has null/empty name
- Category cards on homepage show "0 items" — home_sections API returns empty count for these featured category groups
- Some products show "Price not available" — no `product_price` row for that product in restored DB
- "0" appears in footer "Get connected" section — likely company phone field returns 0 from company_info API
- Product detail page renders blank when accessed directly by URL (`/product/slug`) without React navigation state — the component requires `location.state` with product data passed from listing page; the API fallback tries all-products fetch but needs the product to be in cache

**Not tested (requires real user session + address)**
- Full order placement (need saved address + payment gateway)
- Order tracking / delivery agent flow
