# Srirammart — Complete Test Workflow

**Setup before testing:**
- Backend running on `http://localhost:8070` (restart after any Java changes: `.\mvnw.cmd spring-boot:run -DskipTests`)
- Frontend running on `http://localhost:3000` (`npm start`)
- Open browser DevTools → Network tab to monitor API calls
- Have a test phone number and email ready

**How to read this doc:**
- ✅ Pass criterion — what must be true for the test to pass
- 🌐 Network — the API call that should appear in DevTools
- ❌ Known issue / special note

---

## MODULE 1 — Registration & Login

### T01 — Register new user (email + password)
1. Go to `/register`
2. Fill: name, email, valid 10-digit phone, password
3. Click **Register**

- ✅ Success message or OTP step shown; no 500 error
- 🌐 `POST /users` → 200 or 201; response contains user `id` and `token`

### T02 — Register with duplicate email
1. Try to register with an already-registered email

- ✅ Error message shown (e.g. "Email already taken")
- 🌐 `POST /users` → 400 or 422

### T03 — OTP login — send OTP
1. Go to `/sign-in`, switch to **Login with OTP** tab
2. Enter registered 10-digit phone number
3. Click **Send OTP**

- ✅ "OTP sent" success message shown
- ✅ SMS received on phone within 30 seconds
- 🌐 `POST /user_dashboard/send_login_otp` → 200; `{ "message": "OTP sent to your phone." }`
- ❌ If SMS not received: backend must use `Msg91.sendMsg()` (not `sendOtpWithCountryCode`); check `smsindiahub_enabled=true` in `application-local.properties`

### T04 — OTP login — verify OTP
1. Enter the 6-digit OTP received
2. Click **Verify**

- ✅ Logged in; redirected to home page
- ✅ `token` and `userDetails` written to `localStorage`
- 🌐 `POST /user_dashboard/verify_login_otp` → 200; response has `token` and `user.id`

### T05 — OTP login — wrong OTP
1. Enter an incorrect OTP and click **Verify**

- ✅ Error shown; not logged in

### T06 — Email + password login
1. Go to `/sign-in`
2. Enter registered email + correct password
3. Click **Sign In**

- ✅ Logged in; redirected to home

### T07 — Login with wrong password
1. Enter valid email + wrong password

- ✅ "Invalid credentials" error shown; not logged in

### T08 — Forgot password
1. On `/sign-in`, click **Forgot Password**
2. Enter registered email
3. Click **Send Reset Link**

- ✅ "Reset email sent" message shown
- 🌐 `POST /users/forget_password` → 200

### T09 — Logout
1. While logged in, open account menu in header
2. Click **Logout**

- ✅ `token` and `userDetails` removed from `localStorage`; redirected to home or login
- ✅ Cart icon count resets to 0

---

## MODULE 2 — Header (shared on all pages)

### T10 — Navigation menu loads
1. Visit any page

- ✅ Header nav links are visible (not blank/broken)
- 🌐 `GET /user_dashboard/nav_menu_list` → 200

### T11 — Logo click
1. Click the store logo

- ✅ Navigates to `/`

### T12 — Cart icon
1. While logged in, click the cart icon

- ✅ Navigates to `/view-cart`
- ✅ Cart count badge shows correct number of items

### T13 — Search bar
1. Type a product name in the search bar

- ✅ Navigates to `/category?search=<query>`; results shown

### T14 — Account menu (logged in)
1. Click the user/account icon

- ✅ Dropdown shows: Edit Profile, Order History, Track Order, Logout

### T15 — Account menu (not logged in)
1. While logged out, click account icon

- ✅ Shows login prompt or navigates to `/sign-in`

---

## MODULE 3 — Home Page (`/`)

### T16 — Page loads
1. Go to `/`

- ✅ Page renders without blank screen or console errors
- 🌐 `GET /user_dashboard/all_active_products` → 200; `products[].variants[].actualPrice > 0`
- 🌐 `GET /user_dashboard/all_categories` → 200
- 🌐 `GET /user_dashboard/home_sections` → 200
- 🌐 `GET /user_dashboard/nav_menu_list` → 200

### T17 — Product cards show prices
1. On home page, verify product cards

- ✅ Each product shows a name and non-zero price
- ❌ Price = 0 means `ProductPriceRepository` batch fetch in backend is not working

### T18 — Add to cart from home page product card (single variant)
1. While logged in, click **Add to Cart** on a product with one variant

- ✅ Cart count in header increments by 1
- ✅ No double-URL in Network (`api/v1/ecommerce/api/v1/cart` must NOT appear)
- 🌐 `POST /cart/add` → 200; body = `{ user_id, product_variant_id, quantity: 1 }`

### T19 — Add to cart from home page (multiple variants)
1. Click **Add to Cart** on a product with multiple variants
2. Variant selector modal opens
3. Select a variant, click **Add to Cart**

- ✅ Item added; modal closes; cart count increments
- 🌐 `POST /cart/add` → 200

### T20 — Category navigation from home
1. Click a category link/button on home page

- ✅ Navigates to `/category?id=<categoryId>` (not a blank page)

---

## MODULE 4 — Category Page (`/category?id=<id>`)

### T21 — Products load for category
1. Navigate to `/category?id=109452` (or any valid category)

- ✅ Products listed with names and non-zero prices
- 🌐 `POST /user_dashboard/category_page_data` → 200; `products` array non-empty
- ❌ If empty: check that `product.category_id` for company 5556 is 109452 (not 109453)

### T22 — Add to cart from category page (single variant)
1. While logged in, click **Add to Cart** on a product

- ✅ Toast success; cart count increments
- 🌐 `POST /cart/add` with `{ user_id, product_variant_id, quantity: 1 }` → 200 or 201
- ❌ Must NOT call `POST /cart` (old broken endpoint); must call `/cart/add`

### T23 — Add to cart — variant modal
1. Click on a product with multiple variants

- ✅ Modal opens showing all variants
2. Select a variant, click **Add**
- ✅ Item added; modal closes

### T24 — Inline quantity `+` button (after adding)
1. After adding a product, use the inline `+` button on the category page

- ✅ Quantity shown in button increments
- 🌐 `PUT /cart/update_quantity` → 200; body = `{ cart_item_id, user_id, quantity }`

### T25 — Inline quantity `−` button
1. Decrease quantity to 1, then press `−` again

- ✅ Item removed from cart; counter disappears or shows "Add to Cart"
- 🌐 `POST /cart/remove` → 200

### T26 — Category search/filter
1. Use the search box on the category page to filter products

- ✅ Filtered results shown; no crash
- ✅ Clear search restores full list

### T27 — Subcategory filter
1. Click a subcategory chip/tab if shown

- ✅ Products filtered to that subcategory

---

## MODULE 5 — Products Page (`/products`)

### T28 — All products load
1. Go to `/products`

- ✅ Products listed with names and prices
- 🌐 `GET /user_dashboard/all_active_products` → 200

### T29 — Add to cart from products page
1. Click **Add to Cart**

- ✅ Cart count increments
- 🌐 `POST /cart/add` with `product_variant_id` → 200 or 201

### T30 — Inline +/- on products page
- Same as T24/T25 but on `/products`

---

## MODULE 6 — Product Detail Page (`/product/:name`)

### T31 — Product page loads
1. Click a product card to navigate to its detail page

- ✅ Product name, image, price, description shown

### T32 — Select variant
1. If multiple variants (weights) exist, click each variant

- ✅ Price updates to reflect selected variant

### T33 — Add to cart from product page
1. Select quantity, click **Add to Cart**

- ✅ Cart count increments; success notification
- 🌐 `POST /cart/add` → 200

### T34 — Update quantity on product page
1. Change quantity using +/- on the product page before adding

- ✅ Quantity field updates correctly; no negative or zero values

### T35 — Submit product review
1. While logged in, write a review and click **Submit**

- ✅ Review appears; no error
- 🌐 `POST /user_dashboard/add_user_review` → 200

---

## MODULE 7 — View Cart (`/view-cart`)

### T36 — Cart loads with correct prices
1. Add items to cart, then navigate to `/view-cart`

- ✅ All cart items show product name (not "Product 123") and non-zero price
- ✅ Subtotal, total calculated correctly

### T37 — Cart on direct navigation (cold load)
1. While logged in, open `/view-cart` in a fresh tab without visiting home first

- ✅ Products load and prices show correctly (not ₹0.00)
- ✅ `fetchAllActiveProducts` is dispatched on mount to fill Redux store
- ❌ Previously broken: `cart.length > 0` but `products.length === 0` caused no enrichment

### T38 — Increase quantity `+`
1. Click `+` on any cart item

- ✅ Quantity increments; subtotal updates
- 🌐 `PUT /cart/update_quantity` → 200; `{ cart_item_id, user_id, quantity }`

### T39 — Decrease quantity `−`
1. Click `−` on an item with quantity 2 → goes to 1

- ✅ Quantity decrements; total updates

### T40 — Decrease to 0 removes item
1. Click `−` when quantity is 1

- ✅ Item removed from cart; total recalculates
- 🌐 `POST /cart/remove` → 200

### T41 — Remove button
1. Click the trash/delete icon on a cart item

- ✅ Item removed; success toast shown
- 🌐 `POST /cart/remove` → 200

### T42 — Direct quantity input
1. Click on the quantity number and type a new value (e.g., 5)

- ✅ Quantity updates to typed value
- 🌐 `PUT /cart/update_quantity` → 200

### T43 — Totals recalculate
- ✅ After any change: subtotal, savings, and total all recalculate immediately without page reload

### T44 — Proceed to Checkout button
1. Click **Proceed to Checkout** (or **Place Order** button)

- ✅ Address selection modal or checkout page opens

---

## MODULE 8 — Add Address (`/add-address`)

### T45 — Add new address
1. Fill all required address fields
2. Click **Save Address**

- ✅ Address saved; redirected back to previous page or address list
- 🌐 `POST /save-addresses` → 200 or 201

### T46 — Use current location
1. Click **Use My Current Location**

- ✅ Browser location permission prompt shown
- ✅ On allow: map or address form pre-filled with detected location

### T47 — Address validation
1. Try to save with empty required fields

- ✅ Validation errors shown; form not submitted

---

## MODULE 9 — Place Order (`/place-order`)

### T48 — Order summary shows correctly
1. Navigate to `/place-order?address_id=<id>` after having items in cart

- ✅ Cart items listed with names and prices (non-zero)
- ✅ Address displayed correctly
- ✅ Total amount shown

### T49 — Select delivery date and time slot
1. Pick a future date from the calendar
2. Select a time slot

- ✅ Date and slot selections persist; no errors

### T50 — Place order (Cash on Delivery)
1. Select COD payment, fill required fields, click **Place Order**

- ✅ Success modal shown with order ID (e.g., `ORD-1234567890`)
- ✅ Cart is cleared after order
- 🌐 `POST /orders/place_order` → 200; `{ message: "Order placed successfully", order_id: "ORD-..." }`

### T51 — Place order — empty cart guard
1. Try to place order with empty cart

- ✅ Error message shown; order not created
- 🌐 `POST /orders/place_order` → 400 with `{ message: "Cart is empty, nothing to order" }`

### T52 — Coupon apply
1. Enter a valid coupon code, click **Apply**

- ✅ Discount reflected in total
2. Enter invalid coupon
- ✅ "Invalid coupon" message shown

---

## MODULE 10 — Order History (`/order-history`)

### T53 — Orders list loads
1. While logged in, navigate to `/order-history`

- ✅ Orders listed with order ID, date, status, total price
- ✅ Total price is NOT ₹0.00 on first load (regression check for fix #11)
- 🌐 `POST /orders/get_by_user` → 200; `data[].total_price` is non-null; `data[].order_status` present

### T54 — Order total non-zero (first click, no refresh)
1. Navigate from home → my account → order history (no hard reload)

- ✅ Prices show correctly — NOT ₹0.00
- ❌ Previously broken: backend `get_by_user` only returned 3 fields; now fixed

### T55 — View Receipt / Invoice
1. Click the invoice icon (📄) on any order

- ✅ Invoice modal opens with:
  - Order ID and date
  - Product names (not `undefined`)
  - Unit prices (non-zero)
  - Correct quantities
  - Subtotals and grand total matching order total
  - Shipping address if available

### T56 — Receipt for order placed after fix
1. Place a new order (T50), then go to order history and view receipt

- ✅ Item names and prices shown (saved at order time)

### T57 — Search orders
1. Type an order ID or product name in the search box

- ✅ Filtered results shown; no crash
2. Clear search
- ✅ All orders restored

### T58 — Track Order button
1. Click the location pin icon (📍) on an order

- ✅ Navigates to `/track-order?orderId=<id>` without crash

---

## MODULE 11 — Track Order (`/track-order`)

### T59 — Order status displays
1. Navigate to `/track-order` with a valid orderId

- ✅ Order status (initiated/processing/shipped/delivered) shown
- 🌐 `POST /orders/get_by_user` → 200

### T60 — Order history list in track order
1. Check if order history/timeline is shown

- ✅ Status history displayed in chronological order

---

## MODULE 12 — User Profile (`/edit-profile`)

### T61 — Profile loads
1. Navigate to `/edit-profile` while logged in

- ✅ Name, email, phone pre-filled
- 🌐 `GET /users/{userId}` → 200

### T62 — Update name/phone
1. Change name or phone number
2. Click **Save**

- ✅ Updated values saved; success toast
- 🌐 `PUT /users/{userId}` → 200

---

## MODULE 13 — Change Password (`/change-password`)

### T63 — Change password success
1. Fill current password, new password, confirm
2. Click **Change Password**

- ✅ Success message; able to login with new password
- 🌐 `POST /users/change_password` → 200

### T64 — Wrong current password
1. Enter wrong current password

- ✅ Error message shown

---

## MODULE 14 — Contact Us (`/contact-us`)

### T65 — Submit contact form
1. Fill name, email, message
2. Click **Send Message**

- ✅ Success message
- 🌐 `POST /user_dashboard/add_contact_details` → 200

---

## MODULE 15 — API Double-URL Regression

Open DevTools → Network. Verify NO request URL contains the pattern `api/v1/ecommerce/api/v1/`.

| Action | Correct URL (no doubling) |
|--------|--------------------------|
| GET cart | `…/ecommerce/cart?userId=…` |
| POST add to cart | `…/ecommerce/cart/add` |
| POST remove from cart | `…/ecommerce/cart/remove` |
| PUT update quantity | `…/ecommerce/cart/update_quantity` |
| POST get orders | `…/ecommerce/orders/get_by_user` |
| POST place order | `…/ecommerce/orders/place_order` |
| GET all products | `…/ecommerce/user_dashboard/all_active_products` |
| GET categories | `…/ecommerce/user_dashboard/all_categories` |
| POST category data | `…/ecommerce/user_dashboard/category_page_data` |
| POST login | `…/ecommerce/users/sign_in` |
| POST register | `…/ecommerce/users` |

---

## MODULE 16 — Cross-Module Regression

### T66 — Full happy path
1. Register → Login → Browse category → Add 2 products to cart → Go to cart → Adjust quantity → Proceed → Add address → Place order → View in order history → Open receipt

- ✅ Every step completes without error
- ✅ Order receipt shows correct product names and prices
- ✅ Cart is empty after order

### T67 — Session persistence
1. Log in, add items to cart, close browser tab
2. Reopen the app

- ✅ Still logged in (token in localStorage)
- ✅ Cart loads with same items

### T68 — Add to cart while not logged in
1. Log out, then click **Add to Cart** on any product

- ✅ Redirected to `/sign-in` or shown "Please sign in" message
- ✅ No API call to `/cart/add` attempted without token

### T69 — Protected routes while logged out
1. Try to navigate directly to `/view-cart`, `/place-order`, `/order-history`

- ✅ Redirected to `/sign-in` for each

---

## Checklist: Backend Requirements Before Testing

| Requirement | How to verify |
|-------------|--------------|
| Backend running on port 8070 | `curl http://localhost:8070/api/v1/ecommerce/cart?userId=1 -H "X-Tenant-Domain: localhost"` → not connection refused |
| Tenant registered | `SELECT * FROM ecommerce_tenants WHERE ecommerce_domain = 'localhost';` → 1 row |
| Products have correct category | `SELECT COUNT(*) FROM product WHERE company_id = 5556 AND category_id = 109452 AND deleted = false;` → > 0 |
| Product prices exist | `SELECT COUNT(*) FROM product_price pp JOIN product_variants pv ON pv.product_variant_id = pp.product_variant_id JOIN product p ON p.product_id = pv.product_id WHERE p.company_id = 5556;` → > 0 |
| `contact_id` column exists | `SELECT column_name FROM information_schema.columns WHERE table_name = 'ecommerce_users' AND column_name = 'contact_id';` → 1 row |

---

## Known Dead Code (Do Not Test)

| File | Reason |
|------|--------|
| `CheckoutComponent.jsx` | Not imported anywhere; uses broken DELETE cart API |
| `ViewCartPageV2.jsx` | Not imported anywhere; old version |
