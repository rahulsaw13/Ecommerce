# Module Update Guide — Srimart Ecommerce + DukanSarthi

This guide explains how each module is structured and what to touch
when adding or changing a feature. Read the relevant section before
making any change.

---

## Frontend Modules (`f:\Ecommerce_srimart\src\`)

---

### Product Display (Home Page / Category Page / Products Page)

**What it does:** Fetches products from the backend and renders them
in grids with price, image, and Add to Cart / Out of Stock buttons.

**Key files:**
- `components/userpage/HomePage.jsx` — "All Products" grid, featured sections
- `components/userpage/CategoryProductsPage.jsx` — products filtered by category
- `components/userpage/ProductsPage.jsx` — full product listing
- `components/common-sections/ProductCardSection.jsx` — shared card component

**To update product card UI:**
- Edit `ProductCardSection.jsx` for shared card changes.
- Edit individual page files for page-specific layout.

**To change what data is fetched:**
- Check the API call at the top of each page (uses `allApi.get(...)`)
- Backend endpoints: `GET /user_dashboard/all_active_products`
  and `POST /user_dashboard/category_page_data`

**In_stock logic:**
- Check `variant?.in_stock === false` (explicit false check).
  Do NOT use `!variant.in_stock` — undefined means stock unknown,
  false means confirmed out of stock.

**Price display order:**
- Always use: `discountedPrice || actualPrice || price || 0`
- `discountedPrice` = selling price, `actualPrice` = MRP

---

### Cart

**What it does:** Manages cart state globally. Uses both Redux and
Zustand depending on the component.

**Key files:**
- `redux/slices/cartSlice.js` — Redux cart slice (add, remove, fetch)
- `useCartStore.js` — Zustand store (totals, item counts)
- `components/userpage/ViewCartPage.jsx` — cart UI

**To add a cart feature:**
1. Add the action to `cartSlice.js` as a `createAsyncThunk`
2. Add the case to `extraReducers`
3. Call `dispatch(yourAction(...))` from the component

**Backend cart endpoints (all require auth token):**
- `GET /cart` — fetch cart
- `POST /cart/add` — add item
- `DELETE /cart/remove/{id}` — remove item

---

### Place Order

**What it does:** Collects delivery date, time slot, order type, and
payment method, then submits the cart as an order.

**Key files:**
- `components/userpage/PlaceOrderPage.jsx` — UI and checkout handler
- `redux/slices/orderSlice.js` — `placeOrderFromCart` async thunk

**To add a new field to the order:**
1. Add state in `PlaceOrderPage.jsx` (e.g. `const [newField, setNewField] = useState(...)`)
2. Pass it to `dispatch(placeOrderFromCart({ ..., newField }))` in `handleCheckout`
3. Add `newField` to `orderData` in `orderSlice.js`
4. Read it in `EcommerceAppController.placeOrder` via `payload.get("new_field")`
5. Set it on `salesPayload` and handle it in `EcommerceCheckOutApiController`

**Order type mapping:**
- `home_delivery` → `Constant.ORDER_TYPE_DELIVERY` = `"delivery"`, `shippingType = 1`
- `in_store_pickup` → `Constant.ORDER_TYPE_WALK_IN` = `"walkin"`, `shippingType = 2`

---

### Authentication (Sign In / Register)

**What it does:** Email+password login, OTP login, Google Sign-In,
forgot password, and new user registration.

**Key files:**
- `components/userpage/SignIn.jsx` — all login flows in one component
- `components/userpage/Register.jsx` — registration form
- `redux/slices/authSlice.js` — login, signup, googleSignIn, forgotPassword, resetPassword thunks

**To add a new auth method:**
1. Add a new `createAsyncThunk` in `authSlice.js`
2. Add the case to the slice `extraReducers`
3. Add UI in `SignIn.jsx` with a condition (like `isOtpLoginMode`)
4. Add the backend endpoint in `EcommerceAppController.java`

**Delivery agent login** (`role_id: 3`) is handled separately from customer login:
- Frontend: `isDeliveryMode` flag in `SignIn.jsx`, calls `POST /delivery_agent/login` directly (no Redux thunk)
- Backend: `EcommerceAppController.deliveryAgentLogin` → `JwtProvider.generateDeliveryAgentJwtToken`
- Token carries `userFrontId` + `companyId` claims, extracted via `jwtProvider.extractUserFrontId()` / `extractCompanyIdFromDeliveryToken()`
- Do NOT use `@Transactional` on delivery agent GET endpoints

**Google Sign-In config:**
- `REACT_APP_GOOGLE_CLIENT_ID` in `.env.local`
- See `markdown/google_signin_setup.md`

---

### API Clients

**Key file:** `src/api/api.js`

**Two clients:**
- `allApi` — public endpoints (no auth header)
- `allApiWithHeaderToken` — authenticated endpoints (auto-attaches Bearer token)

**Both have `baseURL` set. Do NOT prefix paths with `/api/v1/ecommerce/`.**

**To add a new API call:**
- Public: `allApi.get('/your-path')` or `allApi.post('/your-path', body)`
- Auth required: `allApiWithHeaderToken.get('/your-path')`

**Tenant header:** Both clients send `X-Tenant-Domain: localhost`
automatically. Do not add it manually in components.

---

### Redux State

**Slices in `src/redux/slices/`:**
| Slice | Purpose |
|---|---|
| `authSlice.js` | Login, signup, Google auth, forgot/reset password |
| `cartSlice.js` | Cart fetch, add, remove |
| `orderSlice.js` | Place order |
| `addressSlice.js` | Fetch, add user addresses |

**To add a new slice:**
1. Create `src/redux/slices/yourSlice.js`
2. Import and add to `src/redux/store.js` under `reducer: {}`

---

## Backend Modules (`F:\dukansarthi\src\main\java\`)

---

### Ecommerce API Controller

**File:** `com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

**Base path:** `POST/GET /api/v1/ecommerce/...`

**What it handles:** All public ecommerce API endpoints — products,
categories, cart, orders, users, auth, stock.

**To add a new ecommerce endpoint:**
1. Add `@GetMapping` or `@PostMapping` method in this class
2. Call `resolveTenant(request)` to get company/branch context
3. Use existing repositories (auto-wired at top of class)
4. Do NOT mark read-only endpoints `@Transactional` — it causes
   PostgreSQL transaction poisoning on any sub-query failure

**Stock check pattern:**
```java
Integer maxYear = null;
try { maxYear = stockMasterRepo.getMaxYearInterval(branchId); } catch (Exception ignored) {}
short effectiveYear = maxYear != null ? maxYear.shortValue() : yearInterval;
```

---

### Ecommerce Checkout Controller

**File:** `com/croods/vyaparerp/controller/api/vcom/EcommerceCheckOutApiController.java`

**Method:** `insertSalesFromONLINEOrder(SalesPayload, short yearInterval)`

**What it does:** Converts an ecommerce order into a DukanSarthi
`SalesVo` and saves it.

**To pass new data from order into the DukanSarthi sale:**
1. Add the field to `SalesPayload.java` (`com/croods/vyaparerp/dto/sales/SalesPayload.java`)
2. Set it on `salesPayload` in `EcommerceAppController.placeOrder`
3. Read it in `insertSalesFromONLINEOrder` and call the appropriate
   `salesVo.set...()` method

---

### POS Controller (DukanSarthi Admin)

**File:** `com/croods/vyaparerp/controller/sales/POSController.java`

**Base path:** `/pos`

**Key endpoints:**
- `GET /pos/{id}` → `viewPos` — order detail page
- `POST /pos/update-delivery-user` — update who delivered the order
- `POST /pos/deliveredby/list` — get list of delivery users

**To add a new field to the POS view page:**
1. Fetch the data in `viewPos` and add it to `ModelAndView` via
   `view.addObject("yourKey", value)`
2. Add the corresponding field to `pos-view.jsp` in the correct
   `shippingDetailsViewDiv` (read-only view) and `shippingDetailsEditDiv`
   (edit form) sections
3. If it requires saving, add a `@PostMapping` endpoint and wire it
   with an AJAX call in the JSP `<script>` section

**JSP editing warning:** The JSP uses heavy tab indentation. When
editing `pos-view.jsp`, always read the exact line bytes first and
use a Python script to match the indentation precisely.

---

### Stock Repository

**File:** `com/croods/vyaparerp/repository/stock/StockMasterRepository.java`

**Key methods:**
- `getMaxYearInterval(branchId)` → `Integer` (not Short — JDBC returns Integer for MAX)
- `getTotalQtyForVariantIds(variantIds, branchId, yearInterval)` → `List<Object[]>`
- `getVarientTotalQty(variantId, branchId, yearInterval)` → `String`

**Important:** Always declare `getMaxYearInterval` return type as
`Integer`, never `Short`. PostgreSQL JDBC returns `Integer` for
`MAX(smallint_column)` aggregates — using `Short` causes a silent
`ClassCastException`.

---

### SalesPayload DTO

**File:** `com/croods/vyaparerp/dto/sales/SalesPayload.java`

**What it is:** The data transfer object that carries order data from
the ecommerce layer into the DukanSarthi sales creation layer.

**Current fields relevant to ecommerce:**
- `orderType` — `"delivery"` or `"walkin"`
- `shippingName`, `shippingPhone`, `shippingAddressLine1`, etc. — customer address
- `paymentMethod` — `"COD"` or online
- `cartDTOs` — list of cart items with variant ID, qty, price

**To add a new field:** Just add `private YourType yourField;` —
Lombok `@Data` generates getter/setter automatically.

---

## Database

**Database:** PostgreSQL

**Key tables:**
| Table | Purpose |
|---|---|
| `ecommerce_users` | Ecommerce app user accounts |
| `ecommerce_orders` | Orders placed through the ecommerce app |
| `ecommerce_order_items` | Line items of each ecommerce order |
| `ecommerce_cart_items` | Current cart contents per user |
| `sales` | DukanSarthi sales records (synced from ecommerce orders) |
| `stock_master` | Stock levels per variant, branch, year |
| `product_price` | Prices per variant (actualPrice, discountedPrice) |
| `ecommerce_tenants` | Tenant config — maps domain to company/branch |

**Useful diagnostic queries:**
```sql
-- Check product-category assignment
SELECT p.product_id, p.category_id, c.company_id
FROM product p
LEFT JOIN category c ON c.category_id = p.category_id
WHERE p.company_id = 5556;

-- Check stock for a variant
SELECT product_variant_id, SUM(quantity), year_interval
FROM stock_master
WHERE branch_id = <your_branch_id>
GROUP BY product_variant_id, year_interval;

-- Check ecommerce_users has google_id column
SELECT column_name FROM information_schema.columns
WHERE table_name = 'ecommerce_users' AND column_name = 'google_id';
```

---
