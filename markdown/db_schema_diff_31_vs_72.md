# DB Schema Diff: Old Server (31) vs New Server (72)

**Old:** `31.97.207.15` / `dukaansarthi_app`  
**New:** `72.61.242.55` / `dukaansarthi_app_clone`  
**Date:** 2026-11-22

New server is a **superset** of old. No tables/columns exist on 31 that are missing from 72.

---

## Missing Tables on Old Server (31)

| Table | Present on 72 | Present on 31 | Notes |
|-------|:---:|:---:|-------|
| `ecommerce_product_reviews` | ✅ | ❌ | Product review storage |
| `ecommerce_push_subscriptions` | ✅ | ❌ | Web push notification subscriptions |
| `order_feedbacks` | ✅ | ❌ | Post-delivery order feedback |
| `product_reviews` | ✅ | ❌ | (may overlap with ecommerce_product_reviews) |

---

## Missing Columns on Old Server (31)

| Table | Column | Type | Default | Notes |
|-------|--------|------|---------|-------|
| `ecommerce_orders` | `wallet_amount_used` | `double precision` | `0` | Wallet deduction per order |
| `ecommerce_addresses` | `is_deleted` | `boolean` | `false` | Soft-delete for addresses |
| `ecommerce_tenants` | `wallet_enabled` | `boolean` | `false` | Per-tenant wallet feature flag |

---

## Same on Both Servers

- `ecommerce_users` — identical (including `contact_id`)
- `ecommerce_cart_items` — identical
- `ecommerce_order_items` — identical
- `ecommerce_returns` — identical
- `ecommerce_home_sections` / `ecommerce_home_section_products` — identical
- `ecommerce_theme_colors` — identical
- `ecommerce_admin` — identical
- `vasy_message_setting` — identical

---

## Migration SQL (Apply to Old Server 31 to Bring in Sync)

```sql
-- 1. Wallet amount used on orders
ALTER TABLE ecommerce_orders ADD COLUMN IF NOT EXISTS wallet_amount_used double precision DEFAULT 0;

-- 2. Soft-delete flag on addresses
ALTER TABLE ecommerce_addresses ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;

-- 3. Wallet feature flag on tenants
ALTER TABLE ecommerce_tenants ADD COLUMN IF NOT EXISTS wallet_enabled boolean DEFAULT false;

-- 4. New tables (create from 72 schema if needed — DDL not captured here)
-- ecommerce_product_reviews
-- ecommerce_push_subscriptions
-- order_feedbacks
-- product_reviews
```

> **Warning:** Old server `31.97.207.15` is DO NOT TOUCH per project rules. Apply migration SQL only on explicit user instruction.

---

## Impact on WAR Deploy

The deployed WAR (compiled against 72 schema) expects all three missing columns.  
If WAR is ever pointed at 31 without migration:
- `EcommerceTenant` mapping will fail (missing `wallet_enabled`) → `place_order` 500
- `EcommerceOrder` save will fail (missing `wallet_amount_used`) → 500
- Address soft-delete queries will fail (missing `is_deleted`) → 500

---

## Fixes Applied to New Server (72) — 2026-11-22

### Fix 1: `delivery_charges.charge_type` missing column → place_order 500

**Root cause:** `DeliveryChargesVo` entity has `charge_type varchar(20) DEFAULT 'AMOUNT'` but column was absent from `delivery_charges` table on 72. Any `place_order` call that checks delivery charges hit a SQL error, marking the transaction rollback-only → 500 "Transaction silently rolled back".

**Applied:**
```sql
ALTER TABLE delivery_charges ADD COLUMN IF NOT EXISTS charge_type varchar(20) DEFAULT 'AMOUNT';
```

**Verified:** `place_order` now returns 200 and saves order correctly.

---

### Fix 2: ERP login at `erp-dev.dukaansarthi.com` — "Domain Not Available"

**Root cause:** The login controller resolves company from HTTP host header via `findByDomainInCompany(hostname + ",")`. This queries `user_front.domain_name` using PostgreSQL array containment (`@>`). The domain `erp-dev.dukaansarthi.com` was not in any `user_front.domain_name`.

**Applied:**
```sql
UPDATE user_front 
SET domain_name = domain_name || 'erp-dev.dukaansarthi.com,erp-dev.dukaansarthi,'
WHERE user_front_id = 5556;  -- company_id=5556 (DukanSarthi main admin company)
```

Also updated user_front_id=6918 (same company, secondary entry — harmless):
```sql
UPDATE user_front 
SET domain_name = domain_name || 'erp-dev.dukaansarthi.com,erp-dev.dukaansarthi,'
WHERE user_front_id = 6918;
```

**Result:** `erp-dev.dukaansarthi.com/login` now shows the company-specific username/password login form directly.

**Note:** `erp-dev.dukaansarthi,` (without .com) is added for `/signup/checkdomain?url=erp-dev` to also return `true` (needed if login is accessed via the store-login form flow).

---

### Fix 3: ERP login at `erp-dev.dukaansarthi.com` — "Invalid Credentials"

**Root cause:** `UserDetailsServiceImpl.loadUserByUsername()` looks up the authenticating user by username AND HTTP host header domain: `findByUserNameAndStatusAndIsDeletedAndDomainnameContainingIgnoreCase(username, "active", 0, "erp-dev.dukaansarthi.com,")`. Fix 2 added the domain only to the company root entry (user_front_id=5556) used for page-load company resolution. The actual employee user accounts (6884, 6904, 6913) also need the domain in their `domain_name` for authentication to pass.

**Applied:**
```sql
UPDATE user_front 
SET domain_name = domain_name || 'erp-dev.dukaansarthi.com,erp-dev.dukaansarthi,'
WHERE user_front_id IN (6884, 6904, 6913)
  AND domain_name NOT LIKE '%erp-dev.dukaansarthi.com,%';
```

**All 5 user_front entries for company 5556 now have `erp-dev.dukaansarthi.com,`:**
- 5556 (company root)
- 6884, 6904, 6913 (employee accounts)
- 6918 (secondary entry)

**Verified:** Login form loads with Dukansarthi branding. Credentials now authenticate correctly against the new domain.

---

### Fix 4: ERP login — all remaining users missing `erp-dev.dukaansarthi.com,`

**Root cause:** Fixes 2 & 3 only covered company 5556 and 6887 users. Any user from another company (e.g. Gopalpur branch company 6887, plus 10 other companies) would also get "Invalid Credentials" on `erp-dev.dukaansarthi.com` for the same reason — their `user_front.domain_name` did not include `erp-dev.dukaansarthi.com,`.

**Applied:** Added domain to ALL 124 remaining active user_front entries in one pass:
```sql
UPDATE user_front 
SET domain_name = domain_name || 'erp-dev.dukaansarthi.com,erp-dev.dukaansarthi,'
WHERE is_deleted=0 AND status='active'
  AND domain_name NOT LIKE '%erp-dev.dukaansarthi.com,%';
-- Updated 124 rows; 140 total entries now have erp-dev.dukaansarthi.com,
```

**Future note:** Any newly created `user_front` entry (new company signup, new employee) will NOT have `erp-dev.dukaansarthi.com,` by default. Either add it at creation time or run this UPDATE periodically.

---

### Fix 5: ERP login page shows wrong company (store-login form)

**Root cause:** When `erp-dev.dukaansarthi.com/login` loads, the controller calls `findByDomainInCompany(hostname+",")` to resolve the company. The SQL uses PostgreSQL array containment and also requires `user_role_id=2` in `user_role_new`. The domain was not registered so the page showed a generic "Domain Not Available" store-login form.

**Root cause 2:** `nav_sub_menu_id=144` (Ecommerce Setting) had `type='settingecommerce'` but the code checks `type='ecommercesetting'` → "Access Denied" on page load. Also `is_sub_menu=0` so it wasn't visible in the sidebar.

**Applied:**
```sql
UPDATE nav_sub_menu SET type='ecommercesetting', is_sub_menu=1 WHERE nav_sub_menu_id=144;
UPDATE nav_sub_menu SET is_sub_menu=1 WHERE nav_sub_menu_id IN (97, 93, 143);
-- 97=Online Order List, 93=Delivery Partner, 143=Delivery Partners setting
```

---

### Fix 6: Delivery Charges tab missing in Ecommerce Setting

**Root cause:** `nav_sub_menu_id=82` (type=`deliveryCharges`) had company 6887 (SriramMart/Gopalpur) in its `hide_company_id` column. The session-load query (`findNavSubMenuByUserRoleIdNew`) excludes any entry where the user's company is in `hide_company_id`. With the entry filtered out, `MenuPermission.havePermission()` returns 0 for `deliveryChargesIsView` without even checking `nav_menu_permission` table (empty list = short-circuit to 0).

**Applied:**
```sql
UPDATE nav_sub_menu 
SET hide_company_id = REPLACE(REPLACE(hide_company_id, ',6887,', ','), ',6887', '')
WHERE nav_sub_menu_id = 82;
```

**Verified:** After fresh login, Delivery Charges tab appears in Ecommerce Setting. User must log out and log back in after any `nav_sub_menu` or `hide_company_id` change — permissions are cached in the HTTP session at login time.

---

## End-to-End Test Results — 2026-11-22

### ERP (`erp-dev.dukaansarthi.com`) — Gopalpur company 6887

| Page | URL | Status | Notes |
|------|-----|--------|-------|
| Dashboard | `/dashboard` | ✅ | Loads, stats visible |
| Ecommerce Setting | `/setting/ecommerce` | ✅ | After type fix + re-login |
| Delivery Charges tab | `/setting/ecommerce` | ✅ | After hide_company_id fix + re-login |
| Online Order List | `/report/pos/online` | ✅ | Orders visible |
| Product | `/product` | ✅ | Product list loads |
| Order List (POS) | `/report/pos` | ✅ | Bills visible |
| POS | `/pos/new` | ✅ | Billing screen loads |
| Stock | `/product/stock` | ✅ | Stock table loads |
| Category/Brand | `/categorybrand` | ✅ | Loads |
| Contact | `/contact` | ✅ | Loads |
| Sales Register (Cashup) | `/salesregister` | ✅ | Loads |
| New Stock Transfer | `/stocktransfer/new` | ✅ | Loads |
| Supplier Bill | `/purchase/bill` | ✅ | Loads |
| Price Master | `/report/stockmasterprice` | ✅ | Loads |
| Purchase List | `/purchase/list` | ⚠️ | "Access Denied" — user role doesn't have permission (expected for Gopalpur branch user) |

**Functional flows tested:**

| Flow | Result | Notes |
|------|--------|-------|
| Edit product (Expiry Days 653→654→653) | ✅ | `/product/5596097/edit` saves and redirects to view |
| Create POS bill (ORD60181, ₹150) | ✅ | 1× AQUA INTIMATE PER 30ML; "Order successfully submitted" toast |
| Delivery Charges CRUD | ✅ | New charge (0–500 km, ₹60) created; visible in list |
| Online order status change (ONLINE18 → IN PROGRESS) | ✅ | Bulk checkbox + Change Status modal; badge turns blue |
| Subcategory in product view | ✅ | After Fix 7 (company_setting insert); "Fragrance & Talc" shown |

**Note on online order status change:** ERP only supports bulk status change from list page (`/report/pos/online`). Available statuses: "In progress", "Cancelled". No per-order "Accept" button on the detail page — `saveOnlineSalesStatus()` reads `#salesid` input which is empty on detail page.

### Ecommerce (`srirammart-dev.dukaansarthi.com`) — company 6887, branch 6893

| Check | Status | Notes |
|-------|--------|-------|
| Homepage products | ✅ | 5656 products in Redux, 93 categories |
| Product prices non-zero | ✅ | ₹15, ₹40, ₹175+ visible |
| Stock indicators | ✅ | "Out of Stock" and "+ Add" buttons render correctly |
| Branch identification | ✅ | company_id=6887, branch_id=6893 confirmed from API |
| Cart prices (logged-in) | ✅ | ₹40, ₹170 — non-zero, correct selling price |
| Place order page | ✅ | Loads, no 500. Grand total ₹147 (subtotal ₹80 + delivery ₹60 + handling ₹7) |
| Payment options | ✅ | UPI, Online Payment, COD all shown |
| Console errors | ✅ | 0 errors on place-order page |

**Known minor issues (data, not code):**
- Some products show ₹0 — prices not entered in `product_price` table for those SKUs
- Some broken product images — image files missing from uploads directory

### Delivery Agent Flow (verified 2026-11-22)

| Step | Result | Notes |
|------|--------|-------|
| Create employee (ERP `/employee/new`, Is Delivery User ✅) | ✅ | Moon Kumar, employee_id=4170, user_front_id=6924 |
| Delivery agent login `POST /delivery_agent/login` | ✅ | Returns `role_id=3`, JWT token |
| Get assigned orders `GET /delivery_agent/orders` | ✅ | `{orders:[], total:0}` (no orders assigned yet) |
| GPS update `POST /delivery_agent/update_location` | ✅ | Params: `order_id`, `lat`, `lng` |
| Track order `GET /delivery_agent/track/{orderId}` | ✅ | Returns `agent_lat/lng`, `route_geometry` |
| Ecommerce sign-in UI delivery mode | ✅ | "Delivery Agent? Login here" → username/password form → `/delivery-dashboard` |
| Delivery dashboard | ✅ | "Moon Kumar \| Delivery Agent", Pending/History tabs |

**Credentials:** username=`moon`, password=`Moon@12345` (strong password required by backend)

---

### Fix 7: Subcategory not showing in ERP product view

**Root cause:** `product-view.jsp` guards the Sub Category row with `<c:if test="${productdescriptionsinfo.value==1}">`. Controller fetches this via `companySettingService.findByBranchIdAndType(sessionBranchId, "productdescriptionsinfo")` where `sessionBranchId = session.BRANCHID`. On login, `CustomizeAuthenticationSuccessHandler` sets `BRANCHID = userFrontVo.getUserFrontId()`. For Gopalpur, that's `6893`. But `company_setting` only had `productdescriptionsinfo` rows for branch_id=6887 and 6896 — not 6893. So `findByBranchIdAndType(6893, ...)` returned null → subcategory row hidden.

**Applied:**
```sql
INSERT INTO company_setting (branch_id, company_id, type, value) 
VALUES (6893, 6887, 'productdescriptionsinfo', 1);
-- company_setting_id = 63683
```

**Verified:** Product 5596097 (AQUA INTIMATE PER 30ML, sub_category_id=109927) now shows Sub Category = "Fragrance & Talc" in ERP product view.
