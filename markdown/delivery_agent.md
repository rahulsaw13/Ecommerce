# Delivery Agent Feature

## Overview

Delivery agents are DukanSarthi `UserFront` users. They log in via the Srimart ecommerce frontend using their ERP username/password and see only the orders assigned to them in DukanSarthi POS.

---

## How It Works End-to-End

```
DukanSarthi Admin
  → sets sales.delivery_status = "Out for delivery"
  → sets sales.delivery_user_id = <user_front_id>

Delivery Agent
  → logs in at /sign-in → "Delivery Agent Login" tab
  → backend authenticates via Spring Security authenticationManager
  → JWT is issued with userFrontId + companyId claims
  → frontend stores token + role_id=3 in localStorage
  → PrivateRoute routes role_id=3 → /delivery-dashboard

DeliveryDashboard
  → calls GET /delivery_agent/orders?status=pending
  → backend extracts userFrontId from JWT
  → queries sales WHERE delivery_user_id = userFrontId AND delivery_status = "Out for delivery"
  → maps salesIds → ecommerce_orders → returns order list
```

---

## Backend Changes (`F:\dukansarthi`)

### 1. JwtProvider
**File**: `src/main/java/com/croods/vyaparerp/config/JwtProvider.java`

Three methods added:

| Method | Purpose |
|--------|---------|
| `generateDeliveryAgentJwtToken(username, userFrontId, companyId)` | Issues JWT with custom claims |
| `extractUserFrontId(token)` | Reads `userFrontId` claim from token |
| `extractCompanyIdFromDeliveryToken(token)` | Reads `companyId` claim from token |

### 2. EcommerceAppController
**File**: `src/main/java/com/croods/vyaparerp/ecommerce/controller/EcommerceAppController.java`

Three endpoints added. **None use `@Transactional`** (read-only GET rule).

#### `POST /delivery_agent/login`
```json
Request:  { "username": "Shobhit", "password": "..." }
Response: { "token": "Bearer ...", "id": 6884, "name": "Shobhit", "username": "Shobhit", "role_id": 3 }
```
- Authenticates via `authenticationManager.authenticate(UsernamePasswordAuthenticationToken)`
- Casts principal to `RequestUserDetails` to read `userFrontId` and `companyId`
- Returns `role_id: 3` so frontend routes to `/delivery-dashboard`

#### `GET /delivery_agent/orders?status=pending`
- `status=pending` → queries `delivery_status = "Out for delivery"`
- `status=history` → queries `delivery_status = "Delivered"`
- Extracts `userFrontId` + `companyId` from JWT (not from session)
- Chain: `salesRepo.findSalesByDeliveryUserId(companyId, "pos", userFrontId, deliveryStatus)` → salesIds → `orderRepo.findByDukansarthiSalesIdInWithDetails(salesIds)` (JOIN FETCH to avoid LazyInitializationException)

#### `GET /delivery_agent/orders/{orderId}`
- Fetches single ecommerce order by DB id
- Verifies the agent is assigned (checks both "Out for delivery" and "Delivered" salesIds) before returning

### Bugs Found & Fixed

**Bug 1 — `delivery_status` string mismatch**  
`Constant.APPSTATUS_OUTFORDELIVERY = "outfordelivery"` but DB stores `"Out for delivery"`.  
**Fix**: Pass literal strings directly: `"pending".equals(status) ? "Out for delivery" : "Delivered"`. Applied in both the orders list query and the order-detail ownership check.

**Bug 2 — `LazyInitializationException` in `buildDeliveryOrderMap`**  
`findByDukansarthiSalesIdIn` returns orders with lazy proxies that fail outside a Hibernate session.  
**Fix**: Added `findByDukansarthiSalesIdInWithDetails` with JOIN FETCH to eagerly load `user`, `shippingAddress`, `orderItems`.

**Bug 3 — Flat vs nested `customer` fields**  
`buildDeliveryOrderMap` was emitting `customer_name`/`customer_phone` (flat) but `DeliveryDashboard.jsx` reads `order.customer.name`/`order.customer.phone_number` (nested).  
**Fix**: Changed to emit `m.put("customer", { name, phone_number })` — falls back to `shippingAddress` fields if `order.getUser()` is null.

**Bug 4 — `JwtAuthTokenFilter` crashes on delivery agent tokens**  
The filter called `loadUserByUsernameForMPOS` for every Bearer token. Delivery agent tokens don't have a corresponding `UserFront` record in the MPOS user table → `UsernameNotFoundException` (log spam).  
**Fix**: Added `isDeliveryAgentToken(token)` in `JwtProvider` (checks for `userFrontId` claim). In `JwtAuthTokenFilter`, delivery agent tokens are skipped — the endpoints do their own JWT claim extraction.  
Note: Spring Security config already has `/api/v1/**` as `permitAll`, so this was never blocking requests — it was only causing log noise.

---

## Frontend Changes (`f:\Ecommerce_srimart`)

### 1. SignIn.jsx — Delivery Agent tab
**File**: `src/components/userpage/SignIn.jsx`

- `isDeliveryMode` boolean state — toggled by "Delivery Agent? Login here" link
- `handleDeliveryAgentLogin` — calls `allApi.post("delivery_agent/login", { username, password })`
- On success: stores `token`, `id`, `name`, `username`, `role_id=3` in localStorage → navigates to `/delivery-dashboard` after 1.5s
- Error displayed inline + via toast
- **Bug fixed**: `user` monitoring `useEffect` (which fires on `checkAuth` finding a prior session) was navigating `role_id !== 1` users to `/`. Fixed by adding `else if (userData.role_id === 3) navigate("/delivery-dashboard")` case.

### 2. DeliveryDashboard.jsx
**File**: `src/components/delivery-agent/DeliveryDashboard.jsx`

Main dashboard for delivery agents:
- Radio toggle: **Pending Deliveries** / **Orders History**
- Search + date filters (sent to backend as query params)
- `fetchAssignedOrders` calls `GET api/v1/delivery_agent/orders?status=<viewMode>&delivery_date=<date>&search=<query>`
- Order cards show: customer name, phone, payment mode (COD/online), price, address, estimated delivery date
- Pending orders → click to navigate to `/delivery-order/{id}`
- History orders → accordion expand to show proof image, notes, COD collection details

**Bug fixed**: Backend returns `{ "orders": [...] }` but component read `response.data.data`.  
**Fix**: `setOrders(response.data.orders ?? [])` + `const filteredOrders = orders ?? []`

---

## Routing

In `App.js`, `role_id=3` routes to `/delivery-dashboard/*`. `PrivateRoute` reads `role_id` from `localStorage.userDetails`.

```
/delivery-dashboard     → DeliveryDashboard.jsx
/delivery-order/:id     → (order detail page, if implemented)
```

---

## DB Queries (Diagnostic)

```sql
-- Check what's stored for a company's online sales
SELECT sales_id, type, delivery_status, delivery_user_id, online_order
FROM sales
WHERE company_id = 5556 AND online_order = 1
ORDER BY sales_id DESC LIMIT 20;

-- Find delivery_user_id → user_front mapping
SELECT user_front_id, user_name, name
FROM user_front
WHERE company_id = 5556 AND is_deleted = 0;

-- Verify assignment: does this delivery agent have pending orders?
SELECT sales_id, delivery_status, delivery_user_id
FROM sales
WHERE company_id = 5556
  AND delivery_user_id = <user_front_id>
  AND delivery_status = 'Out for delivery';
```

---

## How to Assign a Delivery Agent in DukanSarthi

1. Open DukanSarthi → POS → find the ecommerce order
2. Change status to **Out for delivery** (requires clicking through: pending → In progress → Out for delivery)
3. Assign the delivery user in the **Delivery By** field
4. Save — this sets `sales.delivery_user_id` and `sales.delivery_status = 'Out for delivery'`

The delivery agent will see the order on next dashboard refresh.

---

## Watch-Outs

- **`delivery_status` values**: DukanSarthi stores human-readable strings (`"Out for delivery"`, `"Delivered"`, `"pending"`) — NOT the Spring constants (`"outfordelivery"`, `"delivered"`). Always use the literal strings when querying.
- **No `@Transactional` on delivery GET endpoints** — same rule as all ecommerce read endpoints.
- **JWT claims**: use `jwtProvider.extractUserFrontId()` and `jwtProvider.extractCompanyIdFromDeliveryToken()` — do NOT use the standard username claim extraction for these.
- **`delivery_user_id = 0`** means unassigned — the query filters these out naturally since `0` won't match any real `user_front_id`.
- **ecommerce orders without `dukansarthi_sales_id`** (placed before the sync was implemented) will never appear in the delivery dashboard — they have no corresponding `sales` row.
