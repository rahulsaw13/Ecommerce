# API Clients & Endpoint Reference

## Two Axios Clients (`src/api/api.js`)

| Client | Auth | Usage |
|--------|------|-------|
| `allApi` | None | Public endpoints — `allApi.get(path)` / `allApi.post(path, body)` |
| `allApiWithHeaderToken` | Bearer token | Authenticated — same methods, attaches `Authorization: Bearer <token>` from localStorage |

Both clients:
- `baseURL` = `http://localhost:8070/api/v1/ecommerce` — **never** prefix paths with `/api/v1/ecommerce/`
- Set `X-Tenant-Domain: localhost` automatically via request interceptor
- Strip `api/v1/` prefix from any `API_CONSTANTS` paths (which start with `api/v1/`)
- Set `X-Branch-Id: <branch_id>` automatically from `userLocation` cookie (set when user picks delivery location)

`allApiWithHeaderToken` is a **wrapper function** (not an axios instance): `allApiWithHeaderToken(url, data, method, contentType)` — routes to correct HTTP verb on internal `_authAxios` instance.

There is also `API` (default export from `src/services/api.js`) used by Redux slice thunks.

## Path Aliases (`craco.config.js`)

| Alias | Resolves to |
|-------|-------------|
| `@common` | `src/components/common` |
| `@common-sections` | `src/components/common-sections` |
| `@pages` | `src/pages` |
| `@userpage-pages` / `@userpage-components` | `src/components/userpage` |
| `@userpage` | `src/pages/userpage` ← **different from above** |
| `@adminpage-layouts` | `src/components/admin-layouts` |
| `@adminpage-components` | `src/components` |
| `@api` / `@api-constant` | `src/api` |
| `@store` | `src/useCartStore.js` |
| `@config` | `src/config` |
| `@services` | `src/services` |
| `@constants` | `src/constants` |
| `@utils` | `src/utils` |
| `@helper` | `src/helper/helper.js` |
| `@assets` | `src/assets` |
| `@styles` | `src/styles` |
| `@hooks` | `src/hooks` |

## Key Endpoint Shapes

```
GET  /user_dashboard/all_active_products
  Header: X-Branch-Id: <branch_id>  (optional; from userLocation cookie — filters stock per branch)
  → { products: [{ id, name, variants: [{ productVariantId, actualPrice, discountedPrice, in_stock, available_qty }] }] }
  available_qty and in_stock reflect the specified branch's stock; falls back to tenant default branch if header absent

GET  /user_dashboard/all_categories
  → [{ id, name, image_url, parent_id }]

GET  /user_dashboard/nav_menu_list
  → top-level categories (parent_id = null)

POST /user_dashboard/category_page_data  { category_name: "<categoryId>" }
  Header: X-Branch-Id: <branch_id>  (optional; same branch-stock logic as all_active_products)
  → { category: { id, name, image_url }, products: [...], subcategories: [{ id, name, image_url }] }

GET  /cart?userId=<id>
  → { success: true, data: { items: [{ cart_item_id, product_variant_id, name, quantity, mrp, selling_price, ... }] } }
  items[].name = "productName variantName" (e.g. "Rice 500g")

POST /cart/add                { user_id, product_variant_id, quantity }
PUT  /cart/update_quantity    { cart_item_id, user_id, quantity }
POST /cart/remove             { cart_item_id, user_id }

POST /orders/get_by_user      { user_id }
  → { data: [{ id, order_id, order_status, payment_status, total_price, order_items, shipping_address, ... }] }
  payment_status is fetched live from DukanSarthi sales record (not stored value)

POST /orders/place_order      { user_id, total_price, address_id, payment_method, order_type, ... }
  → { message: "Order placed successfully", order_id: "ORD-..." }

PUT  /orders/{orderId}/status { order_status?, payment_status? }
  → admin-only; updates ecommerce_orders fields directly

POST /user_dashboard/send_login_otp  { phone_number }
POST /user_dashboard/verify_login_otp { phone_number, otp }
POST /users                          (signup) { name, email, phone, password, gender }
  → 400 "Email already exists" if email duplicate
  → 400 "Mobile number already registered" if phone duplicate
POST /users/sign_in                  { email, password }
POST /users/google_signin            { token: "<google-jwt>" }
POST /save-addresses                 { user_id, address_type, flat_no, floor, address, city, state, zip_code, name, phone_number, ordering_for, address_label, latitude?, longitude? }
  → 200 on success; lat/lng stored on ecommerce_addresses for delivery agent navigation
GET  /addresses?userId=<id>
  → [{ id, flat_no, floor, address, city, state, zip_code, address_type, address_label, ordering_for, name, phone_number, latitude, longitude }]

POST /delivery_agent/login           { username, password }
  → { token: "Bearer ...", id, name, username, role_id: 3 }
  Authenticates a DukanSarthi UserFront delivery agent. Token encodes userFrontId + companyId.

GET  /delivery_agent/orders?status=pending
  → { data: [{ id, order_id, order_status, payment_status, order_items, shipping_address, ... }] }
  Returns orders assigned to the calling agent (JWT-extracted userFrontId).

GET  /delivery_agent/orders/{orderId}
  → { data: { ...full order detail } }
  Single order detail; validates the agent is assigned before returning.

GET  /user_dashboard/banners
  → { banners: [{ banner_id, banner_title, banner_sub_title, logo }] }
  logo = signed_src (public image URL). Filtered to tenant branch, active only (is_deleted=0).

POST /admin/banners/upload   (multipart/form-data)
  Fields: image (file, required), title (string), sub_title (string), order_by (int, default 0)
  → { status: "success", banner_id, image_url }
  Saves to uploads/{companyId}/product/0/banner_<timestamp>.jpg via HostingerStorageService.

DELETE /admin/banners/{id}
  → { status: "success", message: "Banner deleted" }
  Soft delete — sets is_deleted=1 in banner table.
```

## Price Fields

- `actualPrice` = MRP (original price)
- `discountedPrice` = selling price (what customer pays)
- Display priority: `discountedPrice || actualPrice || price || 0`

## Payment Status Values

Values returned by `POST /orders/get_by_user` (sourced live from DukanSarthi `sales.payment_status`):

| Value | Meaning |
|-------|---------|
| `pending` / `PENDING` | COD order not yet paid |
| `Paid` | Fully paid (receipt added in DukanSarthi POS) |
| `Due` | Unpaid, due date not passed |
| `Overdue` | Unpaid, past due date |
| `Refunded` | Cash refund issued |
| `Partial Refund` | Partial refund |
| `Credit Note Generated` | Credit note issued instead of cash refund |
| `paid_online` | Online payment confirmed |
| `paid_offline` | Manually marked paid offline |
| `failed` | Payment failed |

Frontend `getPaymentStatusLabel()` in `OrderHistoryPage.jsx` maps all of these case-insensitively.

## Order Status Values

Synced back to `ecommerce_orders.order_status` by `OnlineOrderStatusManagementController` when POS operator changes status:

`in_review` → `pending` → `manufacturing_started` → `manufacturing_completed` → `packaging` → `packed` → `shipped` → `delivered`

Also: `cancelled`, `failed`, `refunded`
