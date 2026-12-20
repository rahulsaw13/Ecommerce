# Ecommerce Test Scenarios — srirammart-dev.dukaansarthi.com

**Company:** SriramMart (company_id=6887, branch_id=6893)  
**Date verified:** 2026-11-22  
**Backend:** `erp-dev.dukaansarthi.com` (DukanSarthi ERP)

---

## 1. Homepage

| Step | Action | Expected |
|------|--------|----------|
| 1 | Open `srirammart-dev.dukaansarthi.com` | Homepage loads |
| 2 | Check products visible | Multiple product cards with prices |
| 3 | Confirm prices non-zero | ₹15, ₹40, ₹175+ (not ₹0) |
| 4 | Check stock indicators | "Out of Stock" and "+ Add" buttons render |
| 5 | Console errors | 0 errors |

**Data note:** Some SKUs show ₹0 — price not entered in `product_price` table. Code is correct; data missing.

---

## 2. Authentication

| Step | Action | Expected |
|------|--------|----------|
| 1 | Click Sign In | Sign-in page |
| 2 | Enter mobile number | OTP sent (via SMSIndiaHub) |
| 3 | Enter OTP | Logged in; user object in localStorage |
| 4 | Confirm `role_id` handling | Use `role_id !== 1 && role_id !== 3` to identify ecommerce user (not `role_id === 2`) |

---

## 3. Cart

| Step | Action | Expected |
|------|--------|----------|
| 1 | Add product to cart | Cart badge updates |
| 2 | View cart (`/view-cart`) | Items with prices |
| 3 | Confirm prices from API | Use `cartItem.selling_price`, NOT `variant.discountedPrice` |
| 4 | Adjust quantity | Total updates |

**Critical:** Cart prices must come from `cartItem.selling_price` (from `product_price` table). `variant.discountedPrice` is from `stock_master` batch price which can be purchase cost.

---

## 4. Place Order

| Step | Action | Expected |
|------|--------|----------|
| 1 | Proceed to place order | `/place-order` page loads, no 500 |
| 2 | Confirm address shown | Delivery address picker visible |
| 3 | Confirm price breakdown | Subtotal + delivery charge + handling fee |
| 4 | Delivery charge present | ₹60 (from delivery_charges table, 0–500 range) |
| 5 | Select payment method | UPI / Online Payment / COD all visible |
| 6 | Console errors | 0 errors |

**Requires Fix 1:** `delivery_charges.charge_type` column must exist (ADD COLUMN if not).

---

## 5. Product Pages

| Step | Action | Expected |
|------|--------|----------|
| 1 | Click category | Category products page loads |
| 2 | Search product | Search results appear |
| 3 | Click product | Product description page |
| 4 | Check price shown | Non-zero selling price |
| 5 | Add to wishlist | Heart icon toggles |

---

## 6. Location Picker

| Step | Action | Expected |
|------|--------|----------|
| 1 | Click location icon in header | Location picker popup appears |
| 2 | Allow/deny location | Handles both states |
| 3 | Search area name | Suggestions appear (Google Places) |
| 4 | Select suggestion | Location saved |

**Note:** Location picker must NOT appear on sign-in or delivery agent pages.

---

## 7. Order History

| Step | Action | Expected |
|------|--------|----------|
| 1 | Menu → Orders | Order history page |
| 2 | Confirm past orders listed | ONLINE1, ONLINE2... with dates |
| 3 | Click order | Order detail with items + status |

---

## 8. Delivery Tracking (Track Order)

| Step | Action | Expected |
|------|--------|----------|
| 1 | Click "Track Order" on delivered order | Track order page |
| 2 | Delivery agent sharing GPS | Live map with agent pin |
| 3 | Agent not sharing | "Waiting for delivery agent" message |

**WebSocket:** Backend pushes GPS via `/ws/delivery/**` STOMP endpoint.

---

## 9. Delivery Agent Mode

| Step | Action | Expected |
|------|--------|----------|
| 1 | Sign in with delivery agent credentials | `isDeliveryMode=true` in session |
| 2 | Delivery dashboard shows | `/delivery-dashboard` |
| 3 | Assigned orders listed | Orders with customer name + address |
| 4 | Start tracking | GPS sent to backend every few seconds |

**Token:** Use `extractUserFrontId()` / `extractCompanyIdFromDeliveryToken()`, not `extractUsername()`.

**Verified 2026-11-22** (Moon Kumar, user_front_id=6924):
- Employee creation via ERP `/employee/new` with "Is Delivery User" ✅ — employee_id=4170
- Login API `POST /delivery_agent/login` returns `{role_id:3, name:"Moon Kumar", token: "Bearer ..."}` ✅
- Orders API `GET /delivery_agent/orders` returns `{orders:[], total:0}` (no assigned orders) ✅
- GPS update `POST /delivery_agent/update_location` with `{order_id, lat, lng}` returns `{"message":"ok"}` ✅
- Track endpoint `GET /delivery_agent/track/18` returns `{agent_lat, agent_lng, route_geometry}` ✅
- UI: "Delivery Agent? Login here" link on sign-in page → switches to username/password form ✅
- After login → redirects to `/delivery-dashboard` with "Moon Kumar | Delivery Agent" in header ✅
- Dashboard shows "Pending Deliveries" / "Orders History" tabs, "No pending deliveries" ✅

**Password policy:** Backend enforces strong password (requires uppercase + special char). `123456789` rejected; `Moon@12345` accepted.
**GPS params:** `order_id`, `lat`, `lng` (not `orderId`, `latitude`, `longitude`).

---

## 10. Admin Panel (ERP Integration)

| Step | Action | Expected |
|------|--------|----------|
| 1 | ERP → Online Order List | Shows ecommerce orders as ONLINE1, ONLINE2... |
| 2 | POS bill for ecommerce order | Bill synced from `EcommerceCheckOutApiController.insertSalesFromONLINEOrder` |
| 3 | Stock deducted after order | `in_stock` updated in `stock_master` |

---

## Known Bugs / Limitations

| Item | Note |
|------|------|
| Some ₹0 prices | Missing data in `product_price`; not a code bug |
| Broken product images | Image files missing from uploads dir; not a code bug |
| `in_stock` check | Must use `variant?.in_stock === false` (explicit false), not `!variant.in_stock` |
| Multi-UOM products | Match on both `productVariantId` AND `weight` |
| Timestamp "Invalid Date" | Backend timestamps have `[Asia/Kolkata]` suffix; `normalizeDateValue()` strips it |
| SHOP_INFO coords swapped | `SHOP_INFO.longitude` = actual lat, `.latitude` = actual lng; do NOT fix |

---

## API Notes

- Base URL: none set in `.env.production` (multi-tenant; resolved from hostname)
- Branch: `company_id=6887`, `branch_id=6893` confirmed from API responses
- Auth: JWT in `localStorage` → `Authorization: Bearer {token}` header
- Tenant: `X-Tenant-Domain: {window.location.hostname}` header on all API calls
