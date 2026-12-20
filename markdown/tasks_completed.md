# Tasks Completed — Srimart Ecommerce + DukanSarthi Integration

This file records every significant task completed across both the
React frontend (`f:\Ecommerce_srimart`) and the Spring Boot backend
(`F:\dukansarthi`). Use it to understand what changed and why.

---

## 8. Price Bugs — Homepage Showing Batch/Purchase Price, Multi-UOM Cart Same Price

**Problem:**
1. Homepage showing ₹50000 for LG REFF2 instead of selling price ₹25999.
2. Multi-UOM products (e.g. Bag=₹4800, kg=₹250) both showing same price (₹250) in cart.
3. Cart enrichment in frontend showing batch price (₹50000) instead of cart API price (₹25999).

**Root Cause (Bug 1 — homepage):**
`buildVariantEntries` in `EcommerceAppController.java` read `stock_master` batch prices as primary and `product_price` table as fallback. `stock_master` holds purchase/batch cost (e.g. ₹50000 for LG REFF2); `product_price` holds admin-configured selling price (₹25999). Since the batch price was non-zero, it always won.

**Root Cause (Bug 2 — multi-UOM cart):**
Backend cart API built price map with `putIfAbsent(variantId, dto)`. Multi-UOM products share the same `productVariantId`, so only the first UOM's price was stored and returned for all UOM variants. Frontend also only matched variant by `productVariantId` (not `weight`), always returning the first match.

**Root Cause (Bug 3 — cart price priority):**
`ViewCartPage.jsx` cart enrichment used `variant.discountedPrice` (from Redux store → `stock_master` batch prices) as primary, overriding the correct `cartItem.selling_price` from the cart API (`product_price` table).

**Fix (Bug 1):**
In `buildVariantEntries`: flipped priority — `pricing.getOnlinePrice()` → `pricing.getSellingPrice()` → batch price fallback.

**Fix (Bug 2):**
Backend: price map keyed as `variantId_uomName`; per-item lookup by `variantId + "_" + selectedWeight` with fallback to `variantId`.
Frontend: `variants.find()` matches by both `productVariantId` AND `weight`.

**Fix (Bug 3):**
Cart enrichment: `cartItem.selling_price` (cart API) is primary; `variant.discountedPrice` (product store) is only fallback.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java` (Bugs 1 & 2)
- `f:\Ecommerce_srimart\src\components\userpage\ViewCartPage.jsx` (Bug 3)

---

## 7. Category Images Not Showing (Showing Icons Instead)

**Problem:** Category pages were displaying category icons instead of
actual category images. The mobile header and sidebar showed fallback
icons rather than the uploaded category images.

**Root Cause:** The `POST /user_dashboard/category_page_data` endpoint
existed but was not returning the `image_url` field in the category
response. The frontend received only `id` and `name`, causing it to
fall back to displaying icons.

**Fix:**
- Added `image_url: category.getCategorylogoSignedSrc()` to the category
  response object in `getCategoryPageData`.
- Added subcategory fetching with images: the endpoint now returns
  subcategories with their own `image_url` fields.
- Used existing repository methods to fetch and filter subcategories
  by parent category relationship.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 1. Category Page Showing No Products (500 Error)

**Problem:** Navigating to a category (e.g. "mens") returned a 500
error. No products were displayed even though they existed in the DB.

**Root Cause:** `@Transactional` was on `getCategoryPageData`. A
failing stock IN-clause query poisoned the PostgreSQL transaction.
Every subsequent query on the same connection then failed with
"current transaction is aborted", causing `populateProductImages`
to throw and the endpoint to return 500.

**Fix:**
- Removed `@Transactional` from `getCategoryPageData` in
  `EcommerceAppController.java`.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 2. All Products Showing available_qty: 0 and in_stock: true

**Problem:** Every product in the API response had `available_qty: 0`
and `in_stock: true`, regardless of actual stock.

**Root Cause:** `getMaxYearInterval` in `StockMasterRepository` was
declared to return `Short`. PostgreSQL JDBC returns `Integer` for
`MAX()` aggregates. This caused a silent `ClassCastException` inside
`buildVariantStockMap`, which caught the error and returned the
`STOCK_QUERY_FAILED` sentinel — causing all products to be shown as
in-stock with zero quantity.

**Fix:**
- Changed `getMaxYearInterval` return type from `Short` to `Integer`
  and removed `CAST(... AS SMALLINT)` from the SQL.
- Removed unnecessary `::numeric` cast from `getTotalQtyForVariantIds`
  (quantity column is `double precision`).
- Updated callers in `EcommerceAppController` to use `.shortValue()`.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\repository\stock\StockMasterRepository.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 3. Home Page Not Showing "Out of Stock" for Zero-Stock Products

**Problem:** The "All Products" grid on the home page showed
"Add to Cart" for every product even when the API returned
`in_stock: false`.

**Root Cause:** The home page component did not check the `in_stock`
field from the API response before rendering the button.

**Fix:**
- Added `in_stock === false` check (explicit false, not falsy) in the
  product grid in `HomePage.jsx`.
- Added disabled "Out of Stock" button when `in_stock` is false.
- Fixed price display order: `discountedPrice || actualPrice || price`.

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\HomePage.jsx`

---

## 4. POS Order Detail — "Delivered By" Field

**Problem:** The DukanSarthi POS order detail page (`/pos/{id}`) had
no way to record or update who delivered the order.

**Fix:**
- **Backend (`POSController.java`):**
  - In `viewPos`, fetched delivery user list and current delivered-by
    name into the model.
  - Added `POST /pos/update-delivery-user` endpoint that calls
    `salesRepository.bulkUpdateDeliveredBy`.

- **Frontend (`pos-view.jsp`):**
  - Added dropdown in the shipping edit form populated from
    `${deliveryUserList}` (keys: `id`, `name`).
  - Added "Save Delivered By" button with AJAX POST handler.
  - Added `${deliveredByName}` display row in the view table.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\controller\sales\POSController.java`
- `F:\dukansarthi\src\main\webapp\WEB-INF\view\pos\pos-view.jsp`

---

## 5. Ecommerce Orders Not Setting order_type in Database

**Problem:** All ecommerce orders were saved with a null `order_type`
in the `sales` table. This caused a `NumberFormatException` in the
`viewPos` method when `order_type = "delivery"` was somehow passed as
a path variable.

**Root Cause:** The place-order flow never set `order_type` on the
`SalesVo`. The frontend `PlaceOrderPage.jsx` had an "order type"
selector (Home Delivery / In-Store Pickup) but never passed the
selection to the API.

**Fix:**
- Frontend: `PlaceOrderPage.jsx` now passes `orderType` to
  `placeOrderFromCart`.
- Redux: `orderSlice.js` includes `order_type` in the API body.
- Backend `EcommerceAppController.placeOrder`: reads `order_type`
  from payload, maps `home_delivery` → `"delivery"` and
  `in_store_pickup` → `"walkin"` using `Constant.*`.
- `SalesPayload.java`: added `private String orderType` field.
- `EcommerceCheckOutApiController.insertSalesFromONLINEOrder`:
  sets `salesVo.setOrderType(...)` and `salesVo.setShippingType()`
  (1 = Delivery, 2 = Pickup).

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\PlaceOrderPage.jsx`
- `f:\Ecommerce_srimart\src\redux\slices\orderSlice.js`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\dto\sales\SalesPayload.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\controller\api\vcom\EcommerceCheckOutApiController.java`

---

## 6. Google Sign-In Setup (Configuration Guide)

**Status:** Code is fully implemented on both frontend and backend.
Requires a Google OAuth Client ID to be configured.

**What is implemented:**
- Frontend: Google GSI script loaded, One Tap prompt triggered on
  button click, credential JWT sent to backend.
- Backend: `POST /api/v1/ecommerce/users/google_signin` verifies the
  JWT using `GoogleIdTokenVerifier`, finds or creates the user.

**Configuration required:**
- See `markdown/google_signin_setup.md` for the full step-by-step.

**Key config values needed:**
- Frontend `.env.local`: `REACT_APP_GOOGLE_CLIENT_ID=<your-client-id>`
- Backend `application-local.properties`: `ecommerce.google.client-id=<your-client-id>`
- DB: `ecommerce_users` table must have a `google_id VARCHAR(255)` column.

---

## 8. Order History Page Date and Payment Status Issues

**Problem:**
- Order dates were showing as "Invalid Date" instead of proper formatted dates
- Payment status was not displaying correctly in the order history table

**Root Cause:**
- The `formatDate` function didn't handle invalid date strings properly, causing "Invalid Date" to be displayed
- The `status` field in the order transformation was incorrectly set to `order.payment_status` instead of `order.order_status`
- The sorting function didn't handle invalid dates, potentially causing sorting issues

**Fix:**
- Enhanced `formatDate` function to check for valid dates and return "Invalid Date" for invalid inputs
- Corrected the `status` field mapping to use `order.order_status` instead of `order.payment_status`
- Improved the sorting logic to handle invalid dates by treating them as epoch 0

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\OrderHistoryPage.jsx`

---

## 9. Order History Page Date Format Parsing (Java 8+ Timestamps)

**Problem:**
- Order dates were showing as "Invalid Date" in the order history page
- Backend sends Java timestamps like `"2026-05-09T23:41:40.135428+05:30[Asia/Kolkata]"` which JavaScript Date constructor cannot parse

**Root Cause:**
- JavaScript's `new Date()` doesn't natively support Java 8+ `Instant` timestamp format with timezone and zone info like `[Asia/Kolkata]`
- Simple date parser didn't handle space-separated format or timezone offsets

**Fix:**
- Enhanced `normalizeDateValue()` function to:
  - Strip timezone zone info: `[Asia/Kolkata]` 
  - Handle ISO 8601 with offset: `2026-05-09T23:41:40.135428+05:30`
  - Handle space-separated: `2026-05-09 23:41:40.135428+05:30`
  - Fall back to `Date.parse()` for other formats
- Updated `formatDate()` to use the robust parser
- Updated order sorting to use normalized dates for reliable ordering

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\OrderHistoryPage.jsx`

**Note on Payment Status:**
- COD orders show `payment_status: "PENDING"` until payment is recorded in DukanSarthi POS
- Payment status is now sourced live from DukanSarthi `sales.payment_status` — see task #10

---

## 10. Payment Status Live Sync from DukanSarthi

**Problem:**
- `OrderHistoryPage.jsx` always showed "PENDING" for payment status even after payment was recorded in DukanSarthi POS
- Raw values like `"paid_online"` displayed as `"PAID_ONLINE"` (ugly, underscored)

**Root Cause:**
- `POST /orders/get_by_user` read only `ecommerce_orders.payment_status` — set to `"PENDING"` at order creation and never updated when receipts were added in DukanSarthi POS
- No label mapping existed; `.toUpperCase()` was applied to raw backend strings

**Fix:**
- **Backend `EcommerceAppController.java`**: injected `SalesRepository`; in `get_by_user`, for each order with `dukansarthi_sales_id`, calls `salesRepo.getPaymentStatusBySalesId()` to return live DukanSarthi payment status
- **Backend `OnlineOrderStatusManagementController.java`**: extended order-status sync block to also write `sales.payment_status` back to `ecommerce_orders.payment_status` when POS operator changes order status
- **Frontend `OrderHistoryPage.jsx`**: added `getPaymentStatusLabel()` (maps all DukanSarthi values case-insensitively) and `getOrderStatusLabel()` (maps order status keys to human-readable labels); updated all display sites

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\controller\onlineordermanagement\OnlineOrderStatusManagementController.java`
- `f:\Ecommerce_srimart\src\components\userpage\OrderHistoryPage.jsx`

---

## 11. Full ERP API Audit — All Endpoints Tested (June 2026)

**Purpose:** Exhaustive SSH-based test of all 40+ `EcommerceAppController` endpoints on production server `72.61.242.55`. Confirmed working vs broken.

**Confirmed Working (200 / expected response):**
- `GET /all_categories`, `GET /all_products`, `GET /products/{id}`, `GET /products` with filters
- `POST /users/register`, `POST /user_dashboard/send_login_otp`, `POST /user_dashboard/verify_login_otp`
- `POST /users/admin_login` (note: path is `/users/admin_login`, not `/admin_login`)
- `POST /cart/add_to_cart`, `GET /cart/get_cart`, `PUT /cart/update_quantity`, `DELETE /cart/remove/{id}`
- `POST /save-addresses`, `GET /addresses?user_id=...`
- `POST /orders/place_order`, `POST /orders/get_by_user`
- `GET /user_dashboard/nearest_branch` (params must be `latitude`/`longitude`, not `lat`/`lng`)
- `GET /settings/company_details`, `GET /banners`, `POST /user_dashboard/category_page_data`
- Admin: `GET /admin/orders`, `PUT /admin/orders/{id}/update_status`, `DELETE /admin/orders/{id}`
- Admin: `GET /users/delivery_agents` (after fix below)
- Delivery: `POST /delivery_agent/login`, `GET /delivery_agent/orders`, `PUT /delivery_agent/orders/{id}/accept`, `PUT /delivery_agent/orders/{id}/complete`

**Bugs Found and Fixed:**

### 11a. GET /users/delivery_agents — ClassCastException (500)
**Root cause:** `EmployeeRepository.findDeliveryUsersByBranchIdAndIsDeletedandIsDeliveryUser` returned `List<Map<String,String>>` but JDBC returns `Long` for numeric columns (`employee_id`, `user_front_id`, `delivery_user_status`) regardless of generic type declaration. `EcommerceAppController.getDeliveryAgents` then crashed at `.isEmpty()` on a Long value.
**Fix:**
- Changed repository return type from `List<Map<String,String>>` to `List<Map<String,Object>>`
- Changed controller variable from `List<Map<String,String>>` to `List<Map<String,Object>>`  
- Changed fallback map type from `HashMap<String,String>` to `Map<String,Object>`
- Changed filter from `.isEmpty()` to `!String.valueOf(e.get("user_front_id")).isEmpty()`
- Changed map reads to use `String.valueOf(e.get(...))` for safe type conversion

### 11b. POST /users/google_signin — NullPointerException (500)
**Root cause:** `Map.of("message", "Token verification failed.", "error", e.getMessage())` — `e.getMessage()` can return `null`, and Java's `Map.of()` (Java 11+) does not allow null values, throwing NPE.
**Fix:** Added null guard: `String errMsg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();`

### 11c. Frontend: GOOGLE_AUTH constant pointed to wrong path
**Root cause:** `apiurl.js` had `GOOGLE_AUTH: "api/v1/auth/google"` but actual endpoint is `POST /users/google_signin`.
**Fix:** Updated constant to `"api/v1/users/google_signin"`.

**API Paths That Don't Exist (404, not implemented):**
- `GET /all_sub_categories` — frontend uses it but no backend route
- `GET /homepage_data` — frontend uses it but no backend route  
- `GET /search_products` — frontend uses it but no backend route
- `GET /settings/theme_colors` — frontend uses it but no backend route
- `POST /user_dashboard/add_contact_details` — frontend uses it but no backend route

**Key Parameter Gotchas Discovered:**
- `POST /user_dashboard/send_login_otp` expects `{"phone": "..."}` NOT `phone_number`
- `GET /addresses` param is `user_id` (snake_case) NOT `userId` (camelCase causes Tomcat 400)
- `GET /user_dashboard/nearest_branch` params: `latitude`/`longitude` NOT `lat`/`lng`
- `POST /save-addresses` required fields: `user_id`, `name`, `phone_number`, `city`, `state`, `country`
- `PUT /cart/update_quantity` uses `cartItemId` field from `GET /cart/get_cart` response → actual key is `cart_item_id`
- `DELETE /products/{id}` returns 200 even for non-existent IDs (no existence check — minor)

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\repository\employee\EmployeeRepository.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`
- `f:\Ecommerce_srimart\src\constants\apiurl.js`

---

## 12. Mobile Number Uniqueness on Registration

**Problem:** Users could register multiple accounts with the same phone number, causing OTP login to fail (finds multiple users) and duplicate DukanSarthi contacts.

**Fix:** Added duplicate phone check in `EcommerceAppController.signUp()` before saving the user. Returns `400 "Mobile number already registered"` if `userRepo.findByPhoneNumber(phone)` finds an existing record. Reuses the existing `findByPhoneNumber` repository method already used by OTP login.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 13. Cart Item Name Missing Product Name

**Problem:** `GET /cart` returned `name: "500g"` (variant name only) instead of `"Rice 500g"` (product + variant). Frontend had no way to display what product the cart item was without cross-referencing the product list.

**Fix:** Changed `name` field in `getCartDetails` to `productVo.getName() + " " + variantName` with null safety for both `productVo` and `variantName`.

**Files Changed:**
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 14. Branch-Specific Stock on Product APIs

**Problem:** All users saw the same stock quantities regardless of which branch was nearest to them. `buildVariantStockMap` always used `tenant.getBranchId()` (the tenant default branch).

**Fix (3 files):**
- **Frontend `LocationPickerPopup.jsx`**: Save `branch_id` from `/nearest_branch` API response into the `userLocation` cookie.
- **Frontend `src/api/api.js`**: Both axios interceptors (`allApi`, `_authAxios`) now read `branch_id` from the cookie and attach it as `X-Branch-Id` header on every request.
- **Backend `EcommerceAppController.java`**: Added `resolveBranchId(request, tenant)` helper that reads `X-Branch-Id` header (falls back to `tenant.getBranchId()`). Both `getAllActiveProducts` and `getCategoryPageData` use this instead of `tenant.getBranchId()` when calling `buildVariantStockMap`.

**Result:** A user near Ameerpet branch (id 6905) sees Ameerpet's stock. A user near Begampet (id 6903) sees Begampet's stock.

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\common\LocationPickerPopup.jsx`
- `f:\Ecommerce_srimart\src\api\api.js`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`

---

## 15. Category Images Not Showing (Frontend Nested Field Fix)

**Problem:** Category images were not rendering in `HomePage.jsx` — the mobile and desktop category rows showed icons (fork/spoon, etc.) even when category images were uploaded.

**Root Cause:** The `GET /user_dashboard/all_categories` response wraps the category object:
```json
{ "products_count": 0, "category": { "id": 109591, "name": "sweets", "image_url": "https://..." } }
```
The frontend was reading `category.image_url` (flat), but the field lives at `category.category.image_url` (nested). The backend had already been fixed to return `image_url` inside the nested `category` object, but the frontend was reading the wrong level.

**Fix:** Changed both the mobile and desktop category rendering in `HomePage.jsx` to check `category.image_url || category.category?.image_url` — handles both flat and nested response structures.

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\HomePage.jsx`

---

## 16. Delivery Agent Logout Loop

**Problem:** Clicking logout in the delivery dashboard cleared localStorage but immediately redirected the agent back to `/delivery-dashboard`.

**Root Cause:** `SignIn.jsx` has a `useEffect` watching the Redux `user` state. On page load after logout, the effect fired, saw a non-null `user` in Redux (still populated from the session), and re-redirected to `/delivery-dashboard` before the agent could reach the sign-in page.

**Fix:** Updated `handleLogout` in `DeliveryDashboard.jsx` to dispatch `logoutUser()` (clearing Redux auth state) before clearing localStorage and navigating to `/sign-in`.

```jsx
const handleLogout = async () => {
  try { await dispatch(logoutUser()).unwrap(); } catch (_) {}
  localStorage.removeItem('token');
  localStorage.removeItem('userDetails');
  localStorage.removeItem('cart');
  navigate('/sign-in');
};
```

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\delivery-agent\DeliveryDashboard.jsx`

---

## 17. Multi-UOM / Multi-Variant Products — Separate Cart Items

**Problem:** For products with multiple UOM options (e.g. Rice 1kg and Rice 5kg Bag) that share the same `productVariantId` in DukanSarthi, adding the second UOM variant incremented the first cart item's quantity instead of creating a new separate cart entry.

**Root Cause (3 parts):**

1. **Frontend — cart/add body**: `selected_weight` was not being sent, so the backend had no way to distinguish the two UOM entries.

2. **Backend — duplicate check**: The cart/add endpoint used `findByUserIdAndCompanyIdAndProductVariantProductVariantId` which matched any entry with the same variant ID regardless of weight — incremented instead of creating.

3. **Frontend — variant modal key**: The variant modal computed `vKey = variant_${productVariantId}` for all variants. Both UOM entries shared the same `productVariantId` so they got the same key in `cartItems` state — one always overwrote the other, showing wrong in-cart counts.

**Fix (3 files):**

- **`CategoryProductsPage.jsx`** — sends `selected_weight: variant.weight || null` in cart/add body; changes variant modal `vKey` to use `${product_id}_${weight}` when weight is available (matches the key format `fetchCartItems` already builds).

- **`EcommerceCartItemRepository.java`** — replaced long Spring Data derived method (which caused silent parsing failure) with explicit `@Query` JPQL:
  ```java
  @Query("SELECT c FROM EcommerceCartItem c WHERE c.user.id = :userId AND c.companyId = :companyId AND c.productVariant.productVariantId = :variantId AND c.selectedWeight = :weight")
  Optional<EcommerceCartItem> findByUserAndVariantAndWeight(...);
  ```

- **`EcommerceAppController.java`** — cart/add uses `findByUserAndVariantAndWeight` when `selected_weight` is present; falls back to the original (no-weight) lookup otherwise.

**Result:** Adding 1kg and 5kg Bag now creates two separate cart items. Adding the same UOM again increments the correct entry.

**Files Changed:**
- `f:\Ecommerce_srimart\src\components\userpage\CategoryProductsPage.jsx`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\repository\EcommerceCartItemRepository.java`
- `F:\dukansarthi\src\main\java\com\croods\vyaparerp\ecommerce\controller\EcommerceAppController.java`
