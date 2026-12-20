# Admin Section — DukanSarthi Sync

All changes made in this session to wire up the admin panel with DukanSarthi backend.

---

## Overview: What Syncs Where

| Admin Action | Syncs to DukanSarthi | How |
|---|---|---|
| Update order status | YES | `salesRepo.updateOnlineStatusBySalesId()` |
| Update payment status (paid) | YES | `salesRepo.updatepaidAmount()` |
| Assign delivery agent | YES | Sets order "Out for delivery" in DukanSarthi |
| Accept offline payment | YES | `salesRepo.updatepaidAmount()` |
| Delete order | YES | Cancels in DukanSarthi before deleting |
| Mark order delivered (COD) | YES | `updatepaidAmount()` + payment status = PAID |
| Product list (read) | YES | Reads from DukanSarthi `product`/`product_variants` tables |
| Toggle variant active/inactive | YES | Sets `product_variants.deleted = true/false` |
| Deactivate product | YES | Sets `product.active = false` |
| Orders/Users/Settings/Discounts | No | Ecommerce-only tables |

---

## 1. DB Migration Required

Run this SQL **before** the rebuild:

```sql
ALTER TABLE ecommerce_orders ADD COLUMN IF NOT EXISTS delivery_agent_id BIGINT;
```

---

## 2. Backend Files Modified

### `EcommerceOrder.java`
Added field:
```java
@Column(name = "delivery_agent_id")
private Long deliveryAgentId;
```

### `EcommerceOrderRepository.java`
Added query:
```java
@Query("SELECT o FROM EcommerceOrder o LEFT JOIN FETCH o.user WHERE o.companyId = :companyId ORDER BY o.createdOn DESC")
List<EcommerceOrder> findAllByCompanyIdWithUser(@Param("companyId") Long companyId);
```

### `EcommerceUserRepository.java`
Added methods:
```java
List<EcommerceUser> findByCompanyIdAndRoleId(Long companyId, Integer roleId);
List<EcommerceUser> findByCompanyId(Long companyId);
```

### `EcommerceAppController.java`
Added import: `import org.springframework.data.domain.PageRequest;`

Added **admin product endpoints**:
- `POST /products/filter` — paginated product tree (parent + children variants) read from DukanSarthi product tables
- `GET /products/active_product` — flat list for admin multiselect widgets
- `PATCH /product_variants/{id}` — toggle variant status (`status: 0/1` → sets `deleted=true/false` in DukanSarthi)
- `DELETE /products/{id}` — soft-deletes product (`active=false` in DukanSarthi)

Added **admin order endpoints**:
- `POST /orders/filter` — paginated order list with filters (order_status, payment_status, order_type, batch_number, search)
- `GET /orders/{id}` — full order detail (user, items + prices, shipping address, pricing breakdown)
- `PUT /orders/{id}` — update order; syncs to DukanSarthi
- `PATCH /orders/{id}` — same as PUT
- `GET /orders/{id}/print_workorder` — workorder data for print window
- `POST /orders/{id}/accept_offline_payment` — sets `payment_status=paid_offline`; updates DukanSarthi `paid_amount`
- `DELETE /orders/{id}` — cancels in DukanSarthi, then deletes ecommerce record
- `GET /users/delivery_agents` — list users with `role_id=3`

---

## 3. DukanSarthi Status Mapping

When admin changes `order_status`:

| Frontend value | DukanSarthi `online_order_status` |
|---|---|
| `initiated` / `processing` | `"In progress"` (`Constant.ONLINE_INPROGRESS`) |
| `shipped` | `"Out for delivery"` (`Constant.ONLINE_OUTFORDELIVERY`) |
| `delivered` | `"Delivered"` (`Constant.ONLINE_DELIVERED`) |
| `cancelled` / `failed` / `refunded` | `"Cancelled"` (`Constant.ONLINE_CANCELLED`) |

When delivery agent is assigned → sets `ecommerce_orders.delivery_agent_id` + DukanSarthi status → `"Out for delivery"`.

When `delivered` + COD → also calls `salesRepo.updatepaidAmount()` + sets `payment_status = PAID`.

When `payment_status` set to `paid_online`/`paid_offline`/`PAID` → calls `salesRepo.updatepaidAmount()`.

---

## 4. Backend Rebuild Required

```powershell
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests
java -jar target\vyaparerp-2.0.1.war
```

---

## 5. Watch-Outs

- **`delivery_agent_id` column must be created** before startup — add `ALTER TABLE` SQL to `db_production_commands.sql` or run manually.
- **Product filter loads all products in memory** — acceptable for small store; add DB-level pagination if the catalog grows large.
- **Variant status toggle** maps `status=0 → deleted=true` and `status=1 → deleted=false` in DukanSarthi `product_variants` table.
- **Delete product** calls `deactiveProductById` (sets `active=false`), NOT a hard delete — sales history is preserved.
- **`nonNullStr` helper** is defined in the admin order section; called from both order and product endpoints — fine since it's class-level private.
- **Admin JWT does not carry `userFrontId`** — `alterBy` in DukanSarthi audit uses `tenant.getCompanyId()` as a placeholder for admin actions.
- **Categories, Blogs, Reviews, Settings, Discounts, Home Sections** — these admin sections call ecommerce-only APIs (not DukanSarthi); they need their own CRUD endpoints (not yet implemented, will fail).
