# Session Oct 28 2026 — Delivery Agent + Review Gate Fixes

## Status: IN PROGRESS (backend pending deploy)

---

## 1. Review Gate Fix — DEPLOYED (website) / APK built (app)

**Bug**: `order_status` in DB is `"Delivered"` but code compared against `"DELIVERED"` (all caps) → no delivered customer could ever review.

**Fix applied**:
- `src/components/userpage/CustomerReview.jsx` — changed `'DELIVERED'` → `'Delivered'`
- `F:\EcommerceApp\lib\Screens\product_details_screen.dart` — same fix

**Website**: built + deployed to `/var/www/ecommerce/` on 72.61.242.55  
**App APK**: `F:\EcommerceApp\build\app\outputs\flutter-apk\app-debug.apk` (debug, no signing key available for release)

---

## 2. Delivery Agent — Order Assignment Sync — BACKEND NOT YET DEPLOYED

### 2a. Admin assign from website → app now sees order (DONE in code)
**File**: `EcommerceAppController.java` line ~2987 (`doAdminUpdateOrder`)  
When `delivery_agent_id` is set:
- Syncs `sales.delivery_user_id` + `sales.delivery_status = 'Out for delivery'` via `salesRepo.updateDeliveryUserAndStatusBySalesId()`
- Also auto-sets `ecommerce_orders.order_status = 'Out for delivery'` (unless terminal)

**New query added** in `SalesRepository.java`:
```java
@Modifying @Transactional
@Query(value="update sales set delivery_user_id=?1, delivery_status=?2 where sales_id=?3", nativeQuery=true)
int updateDeliveryUserAndStatusBySalesId(long deliveryUserId, String deliveryStatus, long salesId);
```

### 2b. App pending filter — only show "Out for delivery" orders (DONE in code)
**File**: `EcommerceAppController.java` line ~3335 (`getDeliveryAgentOrders`)  
Changed from "exclude terminal statuses" to "only show `Out for delivery`".

Before:
```java
Set<String> terminalStatuses = Set.of("Delivered","delivered","Cancelled","cancelled","Cancel","cancel");
orders = orders.stream().filter(o -> o.getOrderStatus()==null || !terminalStatuses.contains(o.getOrderStatus()))...
```

After:
```java
orders = orders.stream().filter(o -> "Out for delivery".equalsIgnoreCase(o.getOrderStatus()))...
```

### 2c. Payment auth fix (DONE in code)
`recordCashPayment` now checks that the requesting delivery agent owns the order via `salesRepo.isSaleAssignedToDeliveryUser()`.

---

## 3. Backend Deploy — PENDING

**Changes in `F:\dukansarthi`**:
- `EcommerceAppController.java` — 2a, 2b, 2c above
- `SalesRepository.java` — new `updateDeliveryUserAndStatusBySalesId` method

**Deploy command** (run from PowerShell as-is):
```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17"
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests -q
# Then SCP WAR to server + restart tomcat (see CLAUDE.md deploy procedure)
```

**Server**: root@72.61.242.55, key `~/.ssh/server_72_61_242_55`  
**Deploy procedure**: stop tomcat → rm -rf /opt/tomcat/webapps/ROOT/ → mkdir ROOT → jar xf war inside ROOT → start tomcat

---

## 4. Current DB State (verified 2026-10-28)

Active pending delivery orders (company_id=6887):
| ecom_id | order_status     | delivery_agent_id | sales_id | notes |
|---------|-----------------|-------------------|----------|-------|
| 354     | Out for delivery | 6917 (Akriti)    | 3693740  | synced |
| 357     | Out for delivery | 6917 (Akriti)    | 3693743  | synced |
| 361     | initiated        | 6917 (Akriti)    | 3693748  | NOT Out for delivery — won't show in app (correct) |
| 366     | Out for delivery | 6919 (Chandani)  | 3693770  | synced |

5 ERP-only POS sales (no ecommerce order) — correctly NOT shown in app:
- 3693724 (agent 6917), 3693658, 3693655, 3693586, 3693441 (agent 6919)

---

## 5. What's Left

- [ ] Deploy backend WAR to server (2b + 2c + auto order_status change on agent assign)
- [ ] Manually test: admin assigns delivery agent → check app shows it, website shows "Out for delivery"
- [ ] Flutter release APK needs signing keystore (currently only debug APK available)
