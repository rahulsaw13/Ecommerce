# Session Notes

## Project Structure

- **Frontend**: `f:\Ecommerce_srimart` — React 18 SPA (CRA + CRACO), Redux Toolkit, Zustand, Tailwind CSS
- **Backend**: `F:\dukansarthi` — Spring Boot 3.2.5, multi-tenant, PostgreSQL (`dukaansarthi_latest` DB)
- **Backend base URL**: `http://localhost:8070/api/v1/ecommerce`
- **Tenant**: `X-Tenant-Domain: localhost` header resolves to company 5556 (Srirammart)
- **Database**: PostgreSQL 17, database = `dukaansarthi_latest`, user = `postgres`, password = `root`

---

## What Was Done

### 1. Environment Setup
- Updated `REACT_APP_BASE_URL` in `.env.local` to `http://localhost:8070`
- Fixed `src/api/api.js` baseURL to `http://localhost:8070/api/v1/ecommerce`
- Set `X-Tenant-Domain: localhost` header in both axios instances (`allApi`, `allApiWithHeaderToken`)
- Inserted tenant row in `ecommerce_tenants` table: `localhost` → company 5556, branch from DukanSarthi

### 2. Backend Endpoints Added/Fixed (EcommerceAppController.java)
All changes are in `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

| Endpoint | Change |
|---|---|
| `GET /user_dashboard/all_categories` | Added `id` field to category response |
| `GET /user_dashboard/all_active_products` | Fixed prices: batch-fetch from `product_price` table; added `@Transactional` |
| `PUT /cart/update_quantity` | Added missing endpoint; added `@Transactional` to fix lazy-load crash |
| `POST /user_dashboard/send_login_otp` | Added; accepts phone, sends SMS via `Msg91.sendMsg()` (SMSIndiaHub-aware) |
| `POST /user_dashboard/verify_login_otp` | Added; verifies 6-digit OTP by phone lookup |
| `POST /users` (signUp) | Saves `phoneNumber`; syncs user as DukanSarthi contact via `ContactService` |
| `POST /orders/place_order` | Syncs order to DukanSarthi as cash sale via `EcommerceCheckOutApiController` |
| `POST /user_dashboard/category_page_data` | Added; filters products by category ID across both `category_id` and `sub_category_id` columns |

### 3. Customer/Order Sync to DukanSarthi
- **EcommerceUser.java**: Added `contact_id` field (links to DukanSarthi contact)
- **EcommerceUserRepository.java**: Added `findByPhoneNumber(String)`
- **signUp()**: Calls `ContactService.createContactByEcommerceApi()` → creates customer in DukanSarthi Contacts, stores `contactId`
- **placeOrder()**: Builds `SalesPayload` + `CartAPIDTO` list, calls `insertSalesFromONLINEOrder()` → creates completed cash sale in DukanSarthi
- **DB migration**: `ALTER TABLE ecommerce_users ADD COLUMN IF NOT EXISTS contact_id BIGINT DEFAULT NULL;`

### 4. OTP Login (Phone-based)
- Login with OTP uses **phone number** as identifier (not email)
- Backend finds user by `phone_number`, sends SMS via `Msg91.sendMsg(phone, text, companyId, templateId, senderId)`
- **Critical**: Must use `sendMsg()` not `sendOtpWithCountryCode()` — only `sendMsg()` checks `smsindiahub_enabled`
- Frontend `SignIn.jsx`: renamed `otpLoginEmail` → `otpLoginPhone`; input type `tel`, maxLength 10
- Frontend `Register.jsx`: added phone field (10-digit validation), sends `phone` to backend

### 5. Cart Fixes
- **Price showing 0**: Fixed `ViewCartPage.jsx` enrichment to read `discountedPrice` / `actualPrice` (backend field names), match specific variant by `productVariantId`
- **+/- buttons broken**: Added `@Transactional` to `updateCartQuantity` (lazy-load fix on `EcommerceCartItem.user`)
- **Redux cartSlice**: `updateCartQuantity` thunk uses `cartItemId`; `removeFromCart` uses `cart_item_id`

### 6. Category Page Fixes (multiple layers)
- **Wrong axios usage**: `CategoryProductsPage.jsx` was calling `allApi(url, body, "post")` (old function style) instead of `allApi.post(url, body)`. Fixed all three fetch functions.
- **URL prefix**: Removed `api/v1/` prefix from all URLs — already in axios baseURL.
- **Missing endpoint**: `POST /user_dashboard/category_page_data` didn't exist — added to backend.

### 7. Price = 0 Root Cause Fix
- `ProductVariantsVo.mrp` and `sellingPrice` are `@Transient` — they default to 0 and are never populated by JPA queries. Actual prices are in the `product_price` table.
- **Fix**: Autowired `ProductPriceRepository` in `EcommerceAppController`. Added `buildVariantPriceMap()` helper that batch-fetches prices via `findByProductVariantIdIn(variantIds)`. Both product list endpoints use this.
- **Price priority**: `onlinePrice > 0` → use it; else `sellingPrice`; else fall back to `mrp`.
- **`ProductPriceVo` fields** (table `product_price`): `productVariantId`, `mrp`, `sellingPrice`, `onlinePrice`.

### 8. Category = No Products Root Cause Fix (two layers)
**Layer 1 — Code**: The filter only checked `subCategoryVo` (column `sub_category_id`). `ProductVo` has TWO category columns:
  - `categoryVo` → `product.category_id` (primary)
  - `subCategoryVo` → `product.sub_category_id` (secondary)
  
  Both are `CategoryVo` instances (self-referential category table). `CategoryVo.categoryVo` = parent category via `parent_id` column.
  
  Fixed filter now checks all four combinations: primary direct, primary parent, subcategory direct, subcategory parent.
  Added `@Transactional` so lazy-loaded `categoryVo.getCategoryVo()` resolves inside the transaction.

**Layer 2 — Data**: Products for company 5556 had `category_id = 109453` (which belongs to company 6885). Company 5556's category is `109452`. Fixed with:
```sql
UPDATE product SET category_id = 109452
WHERE company_id = 5556 AND deleted = false AND category_id = 109453;
```

### 9. OTP SMS Not Delivered Fix
- `sendOtpWithCountryCode()` in `Msg91.java` does NOT check `smsindiahub_enabled` — it always calls MSG91.
- `application-local.properties` has `smsindiahub_enabled=true`, so MSG91 calls are irrelevant for this environment.
- Fixed: changed `sendLoginOtp()` to call `Msg91.sendMsg(phone, text, tenant.getCompanyId(), SMSCONSTANT.OTP, "SRMMRT")` which routes to SMSIndiaHub.
- SMSIndiaHub OTP template (from properties): `Welcome to the Srirammart.Your OTP for login is {0}. Please don't share it with anyone.` The `{0}` is replaced automatically by the 6-digit OTP extracted from the message text.

### 10. Order History Page Fixes (Frontend)
- **Invalid dates**: `formatDate` function didn't handle invalid date strings properly, showing "Invalid Date" instead of proper formatted dates or "N/A"
- **Wrong status mapping**: `status` field was incorrectly mapped to `order.payment_status` instead of `order.order_status`
- **Sorting issues**: Order sorting didn't handle invalid dates, potentially causing display issues
- **Fix**: Enhanced `formatDate` with proper validation, corrected status field mapping, improved sorting logic to handle invalid dates

---

## Key Architecture Facts

### API Response Shape
`getAllActiveProducts`:
```json
{ "products": [{ "id": 1, "name": "...", "variants": [{ "productVariantId": 1, "actualPrice": 100, "discountedPrice": 90 }] }] }
```
`getCart`:
```json
{ "success": true, "data": { "items": [...] } }
```

### Two API Clients (Frontend)
| Client | File | How to use |
|---|---|---|
| `allApi` | `src/api/api.js` | `allApi.get(url)` / `allApi.post(url, body)` — no auth header |
| `allApiWithHeaderToken` | `src/api/api.js` | same methods — attaches `Authorization: Bearer {token}` |

### Tenant Resolution
- Every request must carry `X-Tenant-Domain: localhost` (dev) or the production domain
- `ecommerce_tenants` table maps domain → `company_id` + `branch_id`
- Company 5556 is the Srirammart tenant; linked to `localhost` in dev

### Category Structure (DukanSarthi)
- Single `category` table, self-referential via `parent_id`
- `ProductVo` has `category_id` (primary) and `sub_category_id` (secondary), both FK to `category.category_id`
- When category page shows 0 products: check that `product.category_id` or `product.sub_category_id` matches the clicked category ID and belongs to the correct company

### Price Structure (DukanSarthi)
- `ProductVariantsVo.mrp` / `sellingPrice` are `@Transient` — always 0 from JPA
- Actual prices in `product_price` table → `ProductPriceVo` entity
- Fetch via `ProductPriceRepository.findByProductVariantIdIn(List<Long>)` for batch loading

---

## To Start Backend

`.\mvnw.cmd spring-boot:run -DskipTests` **fails on Windows** with `CreateProcess error=206` (classpath too long for Windows 32KB limit with 2960 source files). Use the WAR approach instead:

```powershell
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests          # ~4-5 min; produces target\vyaparerp-2.0.1.war
java -jar target\vyaparerp-2.0.1.war    # starts on port 8070
```

**IntelliJ**: Set "Active profiles" to `local,proxy` in the Spring Boot run config (Edit Configurations → Spring Boot tab). If left blank, `application-local.properties` (which holds `spring.datasource.url`) never loads and the app crashes with "url attribute not specified".

Backend confirms startup with: `"The following 2 profiles are active: 'local', 'proxy'"` and `"Found 298 JPA repository interfaces"`.

### 15. Delivery Agent Login Flow
- **Identity model**: DukanSarthi `UserFront` users. Authenticated via Spring Security `authenticationManager`.
- **JWT**: `JwtProvider.generateDeliveryAgentJwtToken()` embeds `userFrontId` + `companyId` as custom claims. Standard `extractUsername` claim is also set for Spring Security filter compatibility.
- **Backend endpoints** (all in `EcommerceAppController`):
  - `POST /delivery_agent/login` → returns `role_id: 3`, `token`, `id`, `name`, `username`
  - `GET /delivery_agent/orders?status=pending` — no `@Transactional`
  - `GET /delivery_agent/orders/{orderId}` — no `@Transactional`
- **Order lookup chain**: `salesRepo.findSalesByDeliveryUserId(companyId, Constant.SALES_POS, userFrontId, status)` → salesIds → `orderRepo.findByDukansarthiSalesIdIn(salesIds)`
- **Frontend** (`SignIn.jsx`): `isDeliveryMode` state + "Delivery Agent Login" tab. On success stores `role_id=3` in localStorage → `PrivateRoute` routes to `/delivery-dashboard`.

### 10. Double `api/v1/` URL Fix
- `API_CONSTANTS` URLs all start with `api/v1/` (e.g. `CART_URL = "api/v1/cart"`), but `baseURL` already includes `/api/v1/ecommerce`.
- `allApiWithHeaderToken` was an axios instance — when called as a function `(url, data, 'post')`, axios treated `data` as config and defaulted to GET.
- **Fix**: Rewrote `allApiWithHeaderToken` in `src/api/api.js` as a backward-compatible wrapper function that:
  - Strips `api/v1/` prefix from URL
  - Routes to correct HTTP method based on `method` argument
  - Attaches Bearer token from localStorage
  - Uses internal `_authAxios` instance for actual calls

### 11. Order History Price = 0 Fix
- `GET /orders/get_by_user` only returned `id`, `order_id`, `total_price` — missing all other fields and order items.
- Cart checkout in `placeOrder()` never set `item.setPrice()` on order items → price = null in DB.
- **Fix**: Expanded `get_by_user` to return all order fields, order items with price (from `product_price` table if not saved), item name (from `productVo.getName()`), and shipping address.
- Added `@Transactional` to both `get_by_user` and `placeOrder` for lazy-load safety.
- Fixed `placeOrder` cart checkout to batch-fetch prices from `product_price` table and save `item.setPrice()`, `item.setSubtotal()`, and `item.setName()` for each item.

## Pending / Watch Out For
- `insertSalesFromONLINEOrder()` in `placeOrder()` is wrapped in try-catch — order succeeds even if DukanSarthi sync fails. Check backend logs if orders don't appear in DukanSarthi.
- `contactService.createContactByEcommerceApi()` uses current calendar year as `financialYear`. May need adjustment if financial year differs.
- `@Autowired @Lazy EcommerceCheckOutApiController` — if Spring fails to proxy it, the backend won't start. Check startup logs.
- If new products are added in DukanSarthi admin, verify `category_id` is set to a category belonging to company 5556 (not another company's category).
- Existing orders placed before fix #11 have null price on order items — the `get_by_user` endpoint now falls back to live lookup from `product_price` table, so they'll show correct prices.

### 12. Online vs Offline Customer Flag (DukanSarthi)
- Added DB flag on `contact`:
  - `is_online_customer BOOLEAN NOT NULL DEFAULT FALSE`
- Backfill query added:
  - Marks contacts as online where `ecommerce_users.contact_id = contact.contact_id`
- Added DB trigger:
  - On `ecommerce_users` insert/update of `contact_id`, linked contact is auto-marked `is_online_customer = TRUE`

### 13. Backend Mapping for Online Customer
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\vo\contact\ContactVo.java`
  - Added field mapping:
    - `@Column(name = "is_online_customer", columnDefinition = "boolean default false")`
    - `private Boolean isOnlineCustomer = false;`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\service\contact\ContactServiceImpl.java`
  - In `createContactByEcommerceApi(...)`, set:
    - `contact.setIsOnlineCustomer(true);`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\dto\contact\ContactCustomDatatableDTO.java`
  - Added:
    - `public Boolean getIsOnlineCustomer();`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\repository\contact\ContactRepository.java`
  - Added projection alias in customer datatable queries:
    - `COALESCE(contact.is_online_customer, false) as isOnlineCustomer`

### 14. Customer List UI Column (DukanSarthi Contact Page)
- `F:\dukansarthi\src\main\webapp\WEB-INF\view\contact\contactlist.jsp`
  - Added customer source display in datatable:
    - `Online` when `isOnlineCustomer === true`
    - `Offline` otherwise
  - Column title set to `Customer Source`

---

## Latest Updates (Online/Offline Customer + Cart Fixes)

### A) Frontend cart behavior fixes (`f:\Ecommerce_srimart`)

1. `src/components/userpage/ViewCartPage.jsx`
- Added stable sorting for cart items:
  - product name ASC -> weight ASC -> cart item id ASC
- Fixed price fallback when product list is not loaded:
  - uses `variant.discountedPrice/actualPrice` first
  - falls back to `cartItem.price`
- Always dispatches `fetchAllActiveProducts()` on cart page mount so `/view-cart` has fresh variant pricing regardless of navigation path.

### B) DB + SQL changes (`f:\Ecommerce_srimart`)

2. `db_production_commands.sql`
- Added `contact.is_online_customer BOOLEAN NOT NULL DEFAULT FALSE`
- Added backfill query:
  - marks online where `ecommerce_users.contact_id = contact.contact_id`
- Added trigger function + trigger:
  - auto-marks contact online when `ecommerce_users.contact_id` is inserted/updated

### C) DukanSarthi backend changes (`F:\dukansarthi`)

3. `src/main/java/com/croods/vyaparerp/vo/contact/ContactVo.java`
- Added field mapping:
  - `@Column(name = "is_online_customer", columnDefinition = "boolean default false")`
  - `private Boolean isOnlineCustomer = false;`

4. `src/main/java/com/croods/vyaparerp/service/contact/ContactServiceImpl.java`
- In `createContactByEcommerceApi(...)`:
  - sets `contact.setIsOnlineCustomer(true)` for ecommerce-created contacts.

5. `src/main/java/com/croods/vyaparerp/dto/contact/ContactCustomDatatableDTO.java`
- Added:
  - `Boolean getIsOnlineCustomer();`

6. `src/main/java/com/croods/vyaparerp/repository/contact/ContactRepository.java`
- Datatable projection includes:
  - `COALESCE(contact.is_online_customer, false) as isOnlineCustomer`
- Added backend filter condition in count/list/excel queries:
  - `isOnlineCustomer` request param support (`2=All`, `1=Online`, `0=Offline`)

7. `src/main/java/com/croods/vyaparerp/service/contact/ContactService.java`
- Updated method signatures to include `isOnlineCustomer` for:
  - `countByContactCustomDatatable(...)`
  - `findByContactDatatable(...)`
  - `findContactListForExcel(...)`

8. `src/main/java/com/croods/vyaparerp/controller/contact/ContactController.java`
- Reads `isOnlineCustomer` from request params.
- Passes filter to service methods for datatable and excel export.

### D) DukanSarthi contact page UI changes (`F:\dukansarthi`)

9. `src/main/webapp/WEB-INF/view/contact/contactlist.jsp`
- Added filter dropdown in Filter tab:
  - `Customer Source` with `All / Online / Offline`
- Sends `isOnlineCustomer` in:
  - datatable AJAX request
  - excel export request
- Added/updated source display column:
  - renders `Online` if `isOnlineCustomer === true`, else `Offline`
