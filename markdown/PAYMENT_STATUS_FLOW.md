# Payment Status Flow: Frontend ↔ Backend ↔ DukanSarthi

## How Payment Status Is Sourced

Payment status is **read live from DukanSarthi** `sales.payment_status` on every call to `POST /orders/get_by_user`. The `ecommerce_orders.payment_status` column serves only as a fallback when `dukansarthi_sales_id` is null (i.e. the DukanSarthi sync failed at order time).

```
POST /orders/get_by_user
    ↓
For each EcommerceOrder:
    if dukansarthi_sales_id is set:
        salesRepo.getPaymentStatusBySalesId(dukansarthiSalesId)  ← live DukanSarthi value
    else:
        ecommerce_orders.payment_status  ← fallback (usually "PENDING")
    ↓
Returned as "payment_status" in response
```

## Payment Status Lifecycle (COD Order)

```
User places order
    ↓ EcommerceAppController.placeOrder()
ecommerce_orders.payment_status = "PENDING"
sales.payment_status = "Due"  (set by DukanSarthi when sync runs)
    ↓
Merchant opens order in DukanSarthi POS → Receipt tab → adds cash receipt
    ↓ DukanSarthi recalculates
sales.payment_status = "Paid"
    ↓
User opens order history → get_by_user → live lookup
OrderHistoryPage shows: "Paid"
```

## DukanSarthi Payment Status Values

| DukanSarthi value | Frontend label | Color |
|---|---|---|
| `Paid` | Paid | Green |
| `Due` | Due | Yellow |
| `Overdue` | Overdue | Red |
| `Refunded` | Refunded | Orange |
| `Partial Refund` | Partial Refund | Orange |
| `Credit Note Generated` | Credit Note | Purple |
| `cleared` | Cleared | Green |
| `pending` / `PENDING` | Pending | Yellow |
| `paid_online` | Paid Online | Green |
| `paid_offline` | Paid (Cash) | Blue |
| `failed` | Payment Failed | Red |

Label mapping is case-insensitive (`getPaymentStatusLabel()` in `OrderHistoryPage.jsx`).

## Order Status Sync (Bonus: Payment Status Written Back)

When a POS operator clicks the order status badge in DukanSarthi:
1. DukanSarthi calls `POST /onlineorder/onlineSalesStatusChange`
2. `OnlineOrderStatusManagementController` updates `sales.order_status`
3. The same method finds linked `EcommerceOrder` records via `dukansarthi_sales_id` and writes:
   - `order_status` = new status from POS
   - `payment_status` = current `sales.payment_status` (live lookup)

This keeps `ecommerce_orders` in sync even for cases where the live lookup is unavailable.

## Admin Payment Status Update

Admin can override payment status directly via `OrderList.jsx` dropdown:

```javascript
PUT /orders/{orderId}/status
Body: { payment_status: "paid_offline" }
```

Valid values for manual override: `pending`, `paid_online`, `paid_offline`, `failed`, `refunded`

This writes directly to `ecommerce_orders.payment_status` but is immediately overridden by the live DukanSarthi lookup on the next `get_by_user` call if `dukansarthi_sales_id` is set. The live lookup always wins.

## Why All COD Orders Start as "Pending"

COD orders are created with `payment_status = "PENDING"` by design — payment hasn't been received yet. The DukanSarthi side sets `sales.payment_status = "Due"` once the sync runs. Payment status changes to `"Paid"` only when a receipt is added in DukanSarthi POS.

This is correct behavior, not a bug.
