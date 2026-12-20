# Delivery Agent — Session Fixes

All changes made in this session across frontend (`f:\Ecommerce_srimart`) and backend (`F:\dukansarthi`).

---

## 1. Removed "Mark as Damaged" Status

**File**: `src/components/delivery-agent/DeliveryOrderDetails.jsx`

DukanSarthi only supports `"Delivered"` and `"Cancelled"` as delivery outcomes. "Damaged" was a non-existent status.

**Removed:**
- `showDamagedDialog` and `damageReason` state variables
- `openDamagedDialog()` function
- `handleMarkDamaged()` async function
- `'damaged'` case from `handleOrderStatusChange`
- The entire `{/* Mark as Damaged Dialog */}` JSX block (~110 lines)
- Camera label for `currentAction === 'damaged'`

**Changed:**
- `orderStatusOptions` now has exactly 2 entries:
  ```js
  { label: 'Mark as Delivered', value: 'delivered' }
  { label: 'Cancel Order',      value: 'cancelled' }
  ```
- Label was "Cancel / Return Order" → changed to **"Cancel Order"** (no separate return status in DukanSarthi)

---

## 2. Fixed CORS / Network Errors on Settings Fetch

**File**: `src/components/delivery-agent/DeliveryOrderDetails.jsx`  
**File**: `.env.local`

`fetchUpiSettings` called `allApiWithHeaderToken(API_CONSTANTS.SETTINGS_URL, ...)` but `SETTINGS_URL` doesn't exist in `apiurl.js` — it resolved to `undefined`, causing axios to hit the bare base URL `http://localhost:8070/api/v1/ecommerce` → CORS error. The `/settings` endpoint also has no delivery-agent-accessible API.

**Fix:**
- Removed `upiSettings` state and the entire `fetchUpiSettings()` function
- Removed `fetchUpiSettings()` call from `useEffect`
- `generateUpiString()` now reads env vars directly:
  ```js
  const upiId = process.env.REACT_APP_UPI_ID || 'merchant@upi';
  const merchantName = process.env.REACT_APP_UPI_MERCHANT_NAME || 'Srirammart';
  ```
- QR dialog merchant ID display also reads `process.env.REACT_APP_UPI_ID`
- Added to `.env.local`:
  ```
  REACT_APP_UPI_ID=merchant@upi
  REACT_APP_UPI_MERCHANT_NAME=Srirammart
  ```
  *(Update these to the real UPI ID when going to production)*

---

## 3. Fixed Backend Field Mismatches in `buildDeliveryOrderMap`

**File**: `EcommerceAppController.java` → `buildDeliveryOrderMap()` method

| Problem | Fix |
|---|---|
| Shipping address missing `landmark` | Added `addr.put("landmark", a.getLandmark())` |
| Item key was `"name"` but frontend reads `item.product_name` | Changed to `im.put("product_name", item.getName())` |
| Item `weight` field missing | Added `im.put("weight", item.getWeight())` |

---

## 4. Added 5 Missing PATCH Endpoints

**File**: `EcommerceAppController.java`

All delivery agent action endpoints were missing — this caused CORS preflight failure (Spring returns 404 before `@CrossOrigin` headers are added).

Added `import org.springframework.web.multipart.MultipartFile;`

### `PATCH /delivery_agent/orders/{orderId}/mark_delivered`
- Accepts: `delivery_image` (MultipartFile, optional), `delivery_notes`, `delivery_latitude`, `delivery_longitude`
- Verifies agent owns the order (checks `"Out for delivery"` assignment)
- Updates `sales.online_order_status`, `sales.status`, `sales.delivery_status` → `"Delivered"` via `updateOnlineStatusBySalesId`
- For COD orders: sets `sales.paid_amount = order.total_price` and `ecommerce_orders.payment_status = "PAID"`
- Saves `delivery_notes` to `ecommerce_orders.delivery_notes`
- Uses `@Transactional`

### `PATCH /delivery_agent/orders/{orderId}/cancel_order`
- Accepts: `cancellation_reason` (optional), `cancellation_image` (MultipartFile, optional)
- Same ownership check
- Updates all three sales status fields → `"Cancelled"`
- Saves `cancellation_reason` to `ecommerce_orders.delivery_notes`
- Uses `@Transactional`

### `PATCH /delivery_agent/orders/{orderId}/set_payment_method` *(stub)*
- Accepts `{ cod_payment_method: 'cash'|'upi' }` JSON body
- Returns `200 OK` — no DB storage yet (no COD tracking columns in schema)

### `PATCH /delivery_agent/orders/{orderId}/record_cash_payment` *(stub)*
- Accepts `{ cash_received_amount, cash_receiver_name }` JSON body
- Returns `200 OK` — stub

### `PATCH /delivery_agent/orders/{orderId}/reveal_qr` *(stub)*
- Returns `200 OK` — stub

---

## 5. Fixed DukanSarthi Not Updating on Delivery / Payment Not Marked Paid

**File**: `EcommerceAppController.java` → `markOrderDelivered()` and `cancelDeliveryOrder()`

### Root cause — delivery status not showing in DukanSarthi POS

The original code called:
```java
salesRepo.updateStatusAndDeliveryStatusForDeliveryBoyApp(salesId, "Delivered", "Delivered");
// SQL: UPDATE sales SET status=?, delivery_status=? WHERE sales_id=?
```

DukanSarthi POS reads `sales.online_order_status`, which was **never updated**. The order appeared stuck in "pending"/"Out for delivery" in the POS.

**Fix**: Replaced with:
```java
salesRepo.updateOnlineStatusBySalesId(
    Constant.ONLINE_DELIVERED,          // "Delivered"
    List.of(order.getDukansarthiSalesId()),
    userFrontId,
    ZonedDateTime.now());
// JPQL: UPDATE SalesVo SET onlineOrderStatus=?, status=?, deliveryStatus=?, alterBy=?, modifiedOn=? WHERE salesId IN ?
```
This updates all three fields atomically.

### Root cause — payment not marked paid for COD

COD orders have `sales.paid_amount = 0` at placement time. On delivery, the agent collects cash/UPI but the backend was not recording it.

**Fix** (inside `markOrderDelivered`, COD orders only):
```java
if ("cash_on_delivery".equalsIgnoreCase(order.getPaymentMode())) {
    salesRepo.updatepaidAmount(order.getDukansarthiSalesId(), Double.parseDouble(order.getTotalPrice()));
    order.setPaymentStatus("PAID");
}
```
- `updatepaidAmount` → `UPDATE sales SET paid_amount=? WHERE sales_id=?`
- DukanSarthi considers an order paid when `paid_amount = total`

---

## 6. Removed "In-Store Pickup" from Place Order Page

**File**: `src/components/userpage/PlaceOrderPage.jsx`

Removed the "Select Order Type" radio button section (Home Delivery / In-Store Pick Up). Only home delivery is supported.

- Removed `const [orderType, setOrderType] = useState('home_delivery')` state
- Removed the entire `{/* Select Order Type */}` JSX div (~40 lines)
- Hardcoded `orderType: 'home_delivery'` in the order dispatch payload

---

## Backend Rebuild Required

After all backend changes, run:
```powershell
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests
java -jar target\vyaparerp-2.0.1.war
```

Changes compiled in this rebuild:
- `buildDeliveryOrderMap` field fixes (landmark, product_name, weight)
- 5 new PATCH endpoints (mark_delivered, cancel_order, set_payment_method, record_cash_payment, reveal_qr)
- `markOrderDelivered` now uses `updateOnlineStatusBySalesId` + COD payment update
- `cancelDeliveryOrder` now uses `updateOnlineStatusBySalesId`
- `MultipartFile` import added

---

## Watch-Outs

- **Image uploads** (`delivery_image`, `cancellation_image`): files are accepted by the endpoint but **not saved anywhere** — no storage backend is configured yet. The status updates work; images are silently dropped.
- **`set_payment_method` / `record_cash_payment` / `reveal_qr`**: stub endpoints returning 200 OK. No DB columns exist yet to persist COD collection details per delivery.
- **UPI ID**: `REACT_APP_UPI_ID` in `.env.local` is a placeholder. Update it to the merchant's real UPI ID before going live.
- **`online_order_status` values**: DukanSarthi stores human-readable strings — `"Delivered"`, `"Cancelled"`, `"Out for delivery"`, `"In progress"`, `"pending"`. Always use `Constant.ONLINE_*` constants, never hardcode lowercase variants.
