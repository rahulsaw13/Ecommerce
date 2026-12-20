# Changes Log — Ecommerce + DukanSarthi Integration

## DukanSarthi Backend (`F:\dukansarthi`)

---

### ERP price mismatch fix — order item price priority in `EcommerceAppController.java`
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java` (~line 1866)

**Problem**: ERP showed higher total than what customer paid (e.g. customer pays ₹413, ERP shows ₹580, 167 shown as due). Root cause: when creating `EcommerceOrderItem` during `placeOrder`, item price used `product_price.onlinePrice` as first priority. But the product listing and cart API both use `stock_master_price.selling_price` (batch price) as first priority. These two values differ — batch price is what the customer sees and pays, online_price is often the MRP or a higher admin-entered value.

**Example (order 20)**:
- Variant 6110150: batch sell=170, online_price=325 → order stored 325, cart showed 170
- Variant 6110168: batch sell=183, online_price=195 → order stored 195, cart showed 183  
- Items total discrepancy: 520 (order items) vs 353 (customer paid) = 167 diff + same 60 delivery = 580 ERP vs 413 paid

**Fix**: Changed order item price priority to match cart/listing logic — `batchPrice[0]` first, then `onlinePrice`, then `sellingPrice`, then `mrp`.

```java
// Before (wrong — skips batch price):
p = dto.getOnlinePrice() > 0 ? dto.getOnlinePrice()
        : (dto.getSellingPrice() > 0 ? dto.getSellingPrice()
        : (batchPrice != null && batchPrice[0] > 0 ? batchPrice[0] : dto.getMrp()));

// After (correct — matches cart/listing priority):
p = (batchPrice != null && batchPrice[0] > 0) ? batchPrice[0]
        : (dto.getOnlinePrice() > 0 ? dto.getOnlinePrice()
        : (dto.getSellingPrice() > 0 ? dto.getSellingPrice() : dto.getMrp()));
```

---

### N+1. Price priority fix — `buildVariantEntries` in `EcommerceAppController.java`
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

**Problem**: Homepage product listing was showing `stock_master` batch/purchase prices (e.g. ₹50000) instead of admin-configured selling prices from `product_price` table (e.g. ₹25999).

**Fix**: In `buildVariantEntries`, flipped price priority so `product_price` table values (`onlinePrice → sellingPrice`) are primary; `stock_master` batch price is last-resort fallback.

---

### N+2. Multi-UOM cart price fix — weight-aware price map in `EcommerceAppController.java`
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

**Problem**: Cart API returned same price for all UOM variants of a product (e.g. Bag=₹4800 and kg=₹250 both showed ₹250). Multi-UOM products share the same `productVariantId`, so `putIfAbsent(variantId, dto)` only stored the first UOM's price.

**Fix**: Price map now keyed as `variantId_uomName`; per-item lookup uses `variantId + "_" + selectedWeight` with `variantId`-only fallback.

---

## Frontend (`f:\Ecommerce_srimart`)

---

### N+3. Cart enrichment price priority fix — `ViewCartPage.jsx`
**File**: `src/components/userpage/ViewCartPage.jsx`

**Problem**: Cart was showing batch/purchase price (from Redux store → `stock_master`) instead of the correct selling price from the cart API (`product_price` table).

**Fix**: Cart enrichment now uses `cartItem.selling_price` (cart API) as primary; `variant.discountedPrice` (product store) is only used as fallback. Also: variant lookup now matches by both `productVariantId` AND `weight` so multi-UOM products get the correct variant entry.

---

## DukanSarthi Backend (`F:\dukansarthi`) (earlier entries)

---

### 1. ContactVo — NULL primitive crash fixes
**File**: `src/main/java/com/croods/vyaparerp/vo/contact/ContactVo.java`

**Problem**: Hibernate throws `PropertyAccessException: Null value was assigned to a property` when a DB column contains NULL and the Java field is a primitive (`int`/`long`). This was crashing the ecommerce sync thread every time an order was placed.

**Fix**: Changed 16 fields from primitive → boxed types:

| Field | Before | After |
|---|---|---|
| `shopifySync` | `int` | `Integer` |
| `associatedmerchant` | `int` | `Integer` |
| `customerCategoryId` | `long` | `Long` |
| `shopifySourceId` | `long` | `Long` |
| `acceptMarketing` | `int` | `Integer` |
| `applyCreditLimitOnPos` | `int` | `Integer` |
| `isFeedbackGiven` | `int` | `Integer` |
| `wooCommerceCustomerId` | `int` | `Integer` |
| `memberShipNo` | `long` | `Long` |
| `isdefault` | `int` | `Integer` |
| `isBranch` | `int` | `Integer` |
| `accountGroupId` | `long` | `Long` |
| `isMobNoVerify` | `int` | `Integer` |
| `countryDialCodePrefix` | `int` | `Integer` |
| `countryDialCodePrefixWhatsapp` | `int` | `Integer` |
| `isVerified` | `int` | `Integer` |

Also added: `private Boolean isOnlineCustomer = false;`

---

### 2. ProductVariantRepository — NonUniqueResultException fix
**File**: `src/main/java/com/croods/vyaparerp/repository/product/ProductVariantRepository.java`

**Problem**: `findByProductVariantIdForOffline` crashed with `IncorrectResultSizeDataAccessException: 2 results were returned` when a product variant had multiple price records (different UOMs).

**Fix**: Added `LIMIT 1` to the native SQL query.

---

### 3. SalesPayload — Shipping address fields added
**File**: `src/main/java/com/croods/vyaparerp/dto/sales/SalesPayload.java`

**Added fields**:
```java
private String shippingName;
private String shippingPhone;
private String shippingAddressLine1;
private String shippingAddressLine2;
private String shippingCity;
private String shippingState;
private String shippingCountry;
private String shippingPinCode;
```

Used to pass ecommerce shipping address into the DukanSarthi sync without going through the `contact_address` table.

---

### 4. EcommerceCheckOutApiController — Shipping address fallback
**File**: `src/main/java/com/croods/vyaparerp/controller/api/vcom/EcommerceCheckOutApiController.java`

**Problem**: When an ecommerce order syncs to DukanSarthi POS, the `ContactAddressVo` lookup (`findByContactAddressId`) always returns null because ecommerce users don't have rows in the `contact_address` table. The billing/shipping section on the POS bill was blank.

**Fix**: Added `else if` fallback after the `addressVo != null` block — when `addressVo` is null, directly sets `shippingFirstName`, `shippingPhoneNo`, `shippingAddressLine1`, `shippingAddressLine2`, `shippingPinCode` on `SalesVo` using the raw fields from `SalesPayload`.

---

### 5. EcommerceAppController — Full rewrite/expansion
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

#### a) Product prices fixed (`GET /user_dashboard/all_active_products`)
Products previously returned `actualPrice: 0, discountedPrice: 0`. Now fetches real prices from the `product_price` table via `buildVariantPriceMap()`. Uses `online_price` if set, else `selling_price`, else `mrp`.

#### b) Product images populated
Added `populateProductImages()` to fetch image URLs from `product_image` table for each product.

#### c) `GET /user_dashboard/nav_menu_list` — new endpoint
Returns top-level categories (where `parent_id` is null) for the storefront nav menu.

#### d) `POST /user_dashboard/category_page_data` — new endpoint
Filters products by category ID (passed as `category_name`) and returns them with real prices and images.

#### e) OTP login endpoints
- `POST /user_dashboard/send_login_otp` — generates 6-digit OTP, stores in `EcommerceUser.resetOtp`, sends SMS via `Msg91.sendMsg()`
- `POST /user_dashboard/verify_login_otp` — verifies OTP + expiry, returns user data

#### f) DukanSarthi sync on order placement (`POST /orders/place_order`)
When an order is placed:
1. Saves item prices + names from `product_price` table onto each `EcommerceOrderItem`
2. Builds `CartAPIDTO` list from saved items (while still in transaction, before lazy refs are closed)
3. Starts a background thread calling `checkOutApiController.insertSalesFromONLINEOrder()`
4. On success, writes `dukansarthi_sales_id` back to the `EcommerceOrder` row
5. Logs `[ECOM-SYNC] Starting...` / `[ECOM-SYNC] Success:` / `[ECOM-SYNC] EXCEPTION` to stderr

The sync runs in a separate thread so a failure inside `insertSalesFromONLINEOrder` does not mark the outer `placeOrder` transaction rollback-only.

#### g) Shipping address on order placement
- Reads `address_id` from request payload (handles both String `"5"` and Number `5` via `Long.parseLong(String.valueOf(...))`)
- Fetches `EcommerceAddress` by ID and calls `order.setShippingAddress(address)` (saves FK in `ecommerce_orders.shipping_address_id`)
- Passes all address fields through `SalesPayload` to the DukanSarthi sync
- Does NOT use `setConatctAddressId` — ecommerce address IDs are unrelated to `contact_address` IDs and would resolve the wrong row

#### h) `POST /orders/get_by_user` enhanced
Now returns full order details per row: all price fields, shipping address (name/phone/flat/landmark/city/state/country/zip), order items with `image_url`, `product_name`, `price`, `subtotal`. Results sorted newest-first.

#### i) `PUT /orders/{orderId}/status` — new endpoint
Updates `order_status` and/or `payment_status` on an ecommerce order. Used to sync status changes from DukanSarthi back to the ecommerce order table.

#### j) `GET /orders/by_order_id/{orderId}` — new endpoint
Fetches a single order by the string order ID (e.g. `ORD-1234567890`).

#### k) Address endpoints expanded
- `GET /addresses` now returns all fields: `id`, `name`, `phone_number`, `flat_no`, `floor`, `address`, `landmark`, `city`, `state`, `country`, `zip_code`, `address_type`, `address_label`, `ordering_for`
- `POST /save-addresses` — new endpoint to create a new address for a user
- `buildAddressMap()` helper shared by both

#### l) User signup — DukanSarthi contact sync
On new user registration, creates a `ContactVo` record in DukanSarthi via `contactService.createContactByEcommerceApi()` and stores the returned `contact_id` on the `EcommerceUser`. Non-blocking — signup succeeds even if sync fails.

---

### 6. POSController — Receipt save crash fix
**File**: `src/main/java/com/croods/vyaparerp/controller/sales/POSController.java`  
**Line**: ~7931, ~7946

**Problem**: `TransientPropertyValueException: object references an unsaved transient instance — ReceiptVo.partyAccountVo -> AccountCustomVo`. Both the `againstBill` and `AdvancePayment` branches created a `new AccountCustomVo()` with only the ID set. Hibernate treats this as a new transient object and refuses to flush because `@ManyToOne` on `partyAccountVo` has no `CascadeType.PERSIST`.

**Fix**: Replaced both `new AccountCustomVo()` stubs with `accountCustomService.findByAccountCustomId(partyaccountCustomId)` — loads a properly managed entity from the DB, same pattern already used for `cashAccountCustomVo` in the same method.

---

### 6b. POSController — Payment save + Expense save crash fix (same root cause)
**File**: `src/main/java/com/croods/vyaparerp/controller/sales/POSController.java`  
**Lines**: ~8063, ~8186, ~8192

**Problem**: `paymentsave` (supplier payment recording) and the expense branch of the same method had the identical `new AccountCustomVo()` stub pattern:
- `PaymentVo.partyAccountVo` — `@ManyToOne` no cascade → `TransientPropertyValueException` on any supplier payment against a party account
- `ExpenseVo.accountCustomVo` — `@ManyToOne` no cascade → crash on expense save with a vendor account
- `ExpenseItemVo.accountCustomVo` — `@ManyToOne` no cascade → crash on expense item save

**Fix**: Replaced all three stubs with `accountCustomService.findByAccountCustomId(...)` — same fix as receipt save (item 6).

---

### 11. JwtProvider — Delivery Agent JWT support
**File**: `src/main/java/com/croods/vyaparerp/config/JwtProvider.java`

Added three methods for delivery agent authentication:

```java
generateDeliveryAgentJwtToken(String username, long userFrontId, long companyId)
extractUserFrontId(String token)
extractCompanyIdFromDeliveryToken(String token)
```

Token embeds `userFrontId` and `companyId` as custom claims so delivery agent endpoints can identify the caller without a DB lookup.

---

### 12. EcommerceAppController — Delivery Agent endpoints
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

Three new endpoints added. None use `@Transactional` (read-only GET rule).

#### `POST /delivery_agent/login`
Authenticates a DukanSarthi `UserFront` user (Spring Security `authenticationManager`). Returns:
```json
{ "token": "Bearer ...", "id": <userFrontId>, "name": "...", "username": "...", "role_id": 3 }
```

#### `GET /delivery_agent/orders?status=pending`
Returns orders assigned to the calling delivery agent. Chain:
1. Extracts `userFrontId` + `companyId` from JWT via `JwtProvider`
2. Calls `salesRepo.findSalesByDeliveryUserId(companyId, Constant.SALES_POS, userFrontId, deliveryStatus)`
3. Maps returned `salesId`s → `orderRepo.findByDukansarthiSalesIdIn(salesIds)`
4. Returns order list with items, status, address

#### `GET /delivery_agent/orders/{orderId}`
Fetches a single order detail for the delivery agent. Validates the agent is assigned to the order before returning it.

---

## Ecommerce Frontend (`f:\Ecommerce_srimart`)

---

### 13. SignIn.jsx — Delivery Agent Login tab
**File**: `src/components/userpage/SignIn.jsx`

Added a third login mode alongside Email and OTP login:

- `isDeliveryMode` state flag toggled by a "Delivery Agent Login" tab button
- `handleDeliveryAgentLogin` — calls `POST /delivery_agent/login`, stores `token`, `id`, `name`, `username`, `role_id=3` in localStorage, navigates to `/delivery-dashboard`
- On success with `role_id: 3`, `PrivateRoute` in `App.js` routes to the delivery dashboard automatically

---

### 7. Header — User dropdown visibility fix
**File**: `src/components/common/Header.jsx`  
**Line**: 1071

**Problem**: Edit Profile, Order History, and Track Order items in the user dropdown were only shown when `role_id === 2`. Ecommerce OTP-login users are stored via the ecommerce user table and may have no `role_id` at all — so the dropdown items never appeared.

**Fix**: Changed condition from requiring `role_id === 2` to showing for any user that is NOT admin (`role_id !== 1`) and NOT delivery agent (`role_id !== 3`):
```javascript
// Before
(userDetails?.role_id === 2 || userDetails?.user?.role_id === 2)

// After
(userDetails?.role_id !== 1 && userDetails?.role_id !== 3 &&
 userDetails?.user?.role_id !== 1 && userDetails?.user?.role_id !== 3)
```

---

### 8. OrderHistoryPage — Full rewrite
**File**: `src/components/userpage/OrderHistoryPage.jsx`

Copied and enhanced from `C:\Users\rahul\Downloads\build`:
- Invoice/Receipt modal (PrimeReact Dialog) with full price breakdown: MRP subtotal → product discount → selling price subtotal → promo discount → coupon discount → total discounts → tax → handling fee → delivery charge → grand total
- Track Order button per row navigates to `/track-order?orderId=<id>`
- Search bar filtering by order ID or product name
- Separate order status + payment status badges with color coding
- Data mapped from `POST /api/v1/orders/get_by_user`

---

### 9. TrackOrderPage — New page
**File**: `src/components/userpage/TrackOrderPage.jsx`

- Horizontal progress stepper: In Review → Pending → Manufacturing → Packaging → Shipped → Delivered
- `getStepStatus()` maps current `order_status` string to step state (completed / current / inactive)
- Google Maps iframe showing store location; if GPS permission granted, shows delivery route
- Google Distance Matrix API for road distance, Haversine formula as fallback
- Bill details panel: subtotal_mrp, product_discount, subtotal_selling_price, promo_discount, coupon_discount, tax_price, handling_fee, delivery_charge, grand total
- Order items list with product images from `item.image_url`
- Show More / Show Less toggle (shows 3 items by default)

---

---

### 15. HomePage.jsx — Category image nested field fix
**File**: `f:\Ecommerce_srimart\src\components\userpage\HomePage.jsx`

The `all_categories` response wraps images inside a nested `category` object (`category.category.image_url`). Frontend was reading `category.image_url` (flat, always null). Fixed both mobile and desktop category rows to check `category.image_url || category.category?.image_url`.

---

### 16. DeliveryDashboard.jsx — Logout loop fix
**File**: `f:\Ecommerce_srimart\src\components\delivery-agent\DeliveryDashboard.jsx`

Logout cleared localStorage but left Redux `user` state populated. `SignIn.jsx` `useEffect` watching `user` immediately re-redirected to `/delivery-dashboard`. Fixed by dispatching `logoutUser()` before clearing localStorage so Redux state is also cleared.

---

### 17. Multi-UOM Cart — Backend weight-aware lookup
**Files**:
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\repository\EcommerceCartItemRepository.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

Added `@Query` JPQL method `findByUserAndVariantAndWeight` to `EcommerceCartItemRepository`:
```java
@Query("SELECT c FROM EcommerceCartItem c WHERE c.user.id = :userId AND c.companyId = :companyId AND c.productVariant.productVariantId = :variantId AND c.selectedWeight = :weight")
Optional<EcommerceCartItem> findByUserAndVariantAndWeight(...);
```

Cart/add now uses this method when `selected_weight` is present in the payload, falling back to the original (no-weight) lookup for single-variant products. This allows multiple UOM options of the same product (same `productVariantId`) to exist as separate cart items.

---

### 18. CategoryProductsPage.jsx — Multi-UOM cart frontend fixes
**File**: `f:\Ecommerce_srimart\src\components\userpage\CategoryProductsPage.jsx`

Two fixes:
1. **`addToCart` body**: now sends `selected_weight: variant.weight || null` so the backend weight-aware lookup can match correctly.
2. **Variant modal `vKey`**: changed from `variant_${productVariantId}` to `${product_id}_${weight}` when weight is present. Prevents both UOM entries colliding on the same key in the `cartItems` state map.

---

## How Order Status Update Works (DukanSarthi POS)

Order status in DukanSarthi follows a **linear state machine** — each step only shows the next valid option:

```
pending  →  In progress  →  Out for delivery  →  Delivered  →  Return
                ↓                  ↓                  ↓
            Cancelled          Cancelled          Cancelled
```

To move from PENDING to Delivered, click the status badge 3 times (once per step).

**Endpoint**: `POST /onlineorder/onlineSalesStatusChange`  
**Params**: `salesids=<id>`, `onlinestatus=<value>`, `reason=<optional>`

---

## How Payment Status Works

Payment status is **calculated automatically**, not set manually:

| Condition | Status |
|---|---|
| `total == paidAmount` | `Paid` |
| Unpaid, due date not passed | `Due` |
| Unpaid, due date passed | `Overdue` |
| COD order: add receipt in POS | → triggers recalculation → `Paid` |
| Return with cash refund | `Refunded` |
| Return with credit note | `Credit Note Generated` |

To mark a COD order paid: open the order in DukanSarthi → **Receipt** tab → add cash receipt for full amount.

---

## 2026-05-31 — ecommercetest → princedemo backend wiring

### Goal
Make `https://ecommercetest.dukaansarthi.com` send all API calls to `https://princedemo.dukaansarthi.com` instead of `http://localhost:8070`.

### Changes on server (31.97.207.15)

**1. `/opt/projects/ecommerce-react/src/api/api.js` line 133**
```js
// Before
const BASE_URL = "http://localhost:8070/api/v1/ecommerce";
// After
const BASE_URL = (process.env.REACT_APP_BASE_URL || "http://localhost:8070") + "/api/v1/ecommerce";
```

**2. `/opt/projects/ecommerce-react/src/services/api.js` line 21**
```js
// Before
  baseURL: "http://localhost:8070/api/v1/ecommerce",
// After
  baseURL: (process.env.REACT_APP_BASE_URL || "http://localhost:8070") + "/api/v1/ecommerce",
```

**3. `/opt/projects/ecommerce-react/src/components/userpage/ViewCartPage.jsx`** (2 fetch calls)
```js
// Before
fetch(`http://localhost:8070/api/v1/ecommerce/addresses?user_id=${userDetails.id}`, ...)
fetch(`http://localhost:8070/api/v1/ecommerce/addresses/${addressId}`, ...)
// After
fetch(`${process.env.REACT_APP_BASE_URL || "http://localhost:8070"}/api/v1/ecommerce/addresses?user_id=${userDetails.id}`, ...)
fetch(`${process.env.REACT_APP_BASE_URL || "http://localhost:8070"}/api/v1/ecommerce/addresses/${addressId}`, ...)
```

**4. `/opt/projects/ecommerce-react/.env.local`** (created/updated on server)
```
REACT_APP_BASE_URL=https://princedemo.dukaansarthi.com
```

**5. React app rebuilt** (`npm run build`) and deployed to `/var/www/html/ecommercetest/`

**6. `dukaansarthi_app_clone.ecommerce_tenants`** — inserted missing tenant row:
```sql
INSERT INTO ecommerce_tenants (ecommerce_domain, erp_domain, company_id, branch_id, created_on, modified_on)
VALUES ('localhost', 'localhost', 5556, 5556, NOW(), NOW());
```

**7. `/var/lib/tomcat10/webapps_princedemo/ROOT/WEB-INF/classes/application-prod.properties`**
CORS updated:
```
VASY_ALLOW_ORIGINS=https://ecommercetest.dukaansarthi.com,https://*.dukaansarthi.com,http://31.97.207.15:8004
```

**Verified**: `https://princedemo.dukaansarthi.com/api/v1/ecommerce/user_dashboard/all_active_products` → **200**

---

## 2026-05-31 — Database: dukaansarthi_app_clone

### What was done
- Cloned `dukaansarthi_app` → `dukaansarthi_app_clone` using `pg_dump -Fc` + `pg_restore -j 4` (live, no downtime)
- Ran `db_production_migration.sql` on the clone (file: `f:\Ecommerce_srimart\db_production_migration.sql`):
  - Added `ecommerce_users.contact_id BIGINT`
  - Added `ecommerce_orders.dukansarthi_sales_id BIGINT`
  - Added `ecommerce_orders.delivery_agent_id BIGINT`
  - Added `contact.is_online_customer BOOLEAN DEFAULT FALSE`
  - Created trigger `trg_mark_contact_online_from_ecommerce_user`
  - Inserted `ecommerce_tenants` localhost row (also inserted separately above)
- Added `unit_of_measurement.printkot INT DEFAULT 0` (clone only, not in source `dukaansarthi_app`)

### Clone DB connection details
```
Host:     31.97.207.15:5432
DB:       dukaansarthi_app_clone
User:     dukaansarthi_user
Password: Springboot@2020
```

---

## Pending / To Do

- [ ] Apply the same 3-file URL fix to LOCAL codebase (`F:\Ecommerce_srimart\`):
  - `src/services/api.js` line 21
  - `src/components/userpage/ViewCartPage.jsx` (2 fetch calls)
  (These were only fixed on the server copy, not locally)
- [ ] Run `db_production_migration.sql` on the actual `dukaansarthi_app` (currently only done on clone)
- [ ] Reduce Java heap in `/etc/default/tomcat10`: `-Xmx4096m` → `-Xmx2048m` (saves ~2GB RAM)
- [ ] Reduce PostgreSQL 17 `max_connections`: 10000 → 200 in `/etc/postgresql/17/main/postgresql.conf`

---

## 10. Payment Status — Live Sync from DukanSarthi (Frontend + Backend)

**Problem**: `OrderHistoryPage.jsx` always showed "PENDING" for payment status even after payment was recorded in DukanSarthi POS. Labels also showed raw values like "PAID_ONLINE" (underscores, uppercase).

**Root cause**: `POST /orders/get_by_user` read only `ecommerce_orders.payment_status`, set to `"PENDING"` at creation and never updated when receipts were added in DukanSarthi.

**Fix — Backend (`EcommerceAppController.java`)**:
- Injected `SalesRepository salesRepo`
- In `get_by_user`, for each order with `dukansarthi_sales_id`, calls `salesRepo.getPaymentStatusBySalesId()` and uses the live DukanSarthi `sales.payment_status` value

**Fix — Backend (`OnlineOrderStatusManagementController.java`)**:
- Extended order status sync block to also call `salesRepository.getPaymentStatusBySalesId()` and write result to `ecommerce_orders.payment_status` whenever POS operator changes order status

**Fix — Frontend (`OrderHistoryPage.jsx`)**:
- Added `getPaymentStatusLabel(status)` — maps all DukanSarthi values case-insensitively: `"Paid"` → "Paid", `"paid_online"` → "Paid Online", `"paid_offline"` → "Paid (Cash)", `"failed"` → "Payment Failed", etc.
- Added `getOrderStatusLabel(status)` — maps order status keys: `"in_review"` → "In Review", `"manufacturing_started"` → "Manufacturing", etc.
- Updated all display sites (desktop badge, mobile badge, receipt modal) to use label functions instead of `.toUpperCase()`
- Added color mappings for DukanSarthi-specific values: `due`, `overdue`, `partial refund`, `credit note generated`, `cleared`

---

## 2026-06-13 — Registration, Cart Name, Branch-Specific Stock

### 15. Mobile Number Uniqueness — `POST /users`
**File**: `EcommerceAppController.java`
Added phone uniqueness check before saving: `userRepo.findByPhoneNumber(phone).isPresent()` → returns `400 "Mobile number already registered"`.

### 16. Cart Item Name — `GET /cart`
**File**: `EcommerceAppController.java`
`items[].name` now returns `productName + " " + variantName` (e.g. `"Rice 500g"`) instead of just the variant name.

### 17. Branch-Specific Stock — `GET /user_dashboard/all_active_products` + `POST /user_dashboard/category_page_data`
**Files**: `EcommerceAppController.java`, `LocationPickerPopup.jsx`, `src/api/api.js`

Both product endpoints now read `X-Branch-Id` request header and pass it to `buildVariantStockMap()`. If absent, falls back to `tenant.getBranchId()`.

Frontend changes:
- `LocationPickerPopup.jsx` saves `branch_id` from `/nearest_branch` response into `userLocation` cookie.
- Both axios interceptors (`allApi`, `_authAxios`) read `branch_id` from cookie and attach `X-Branch-Id` header on every request.

New backend helper: `resolveBranchId(HttpServletRequest, EcommerceTenant)` — reads `X-Branch-Id` header, falls back to tenant default.
