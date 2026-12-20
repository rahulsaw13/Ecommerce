# Common Gotchas & Traps

## Frontend

### API & Data

- **Double URL**: `API_CONSTANTS` paths start with `api/v1/` but `baseURL` already contains `/api/v1/ecommerce`. Both axios clients strip `api/v1/` via interceptor. Never prefix paths manually — check Network tab for `api/v1/ecommerce/api/v1/` if requests fail.
- **`allApiWithHeaderToken` is a function, not an axios instance**: calling it as `allApiWithHeaderToken(url, data, 'post')` is correct. Do NOT use `.post()` / `.get()` on it directly.
- **`@userpage-pages` vs `@userpage`**: `@userpage-pages` → `src/components/userpage`; `@userpage` → `src/pages/userpage`. These are different directories.
- **Commented-out code**: `api.js`, `cartSlice.js`, etc. contain large blocks of old commented-out code. This is intentional refactoring history — do not delete without reading the active implementation below.

### Product & Pricing

- **Prices show as 0**: `ProductVariantsVo.mrp` and `sellingPrice` are `@Transient` in the backend — always 0 from JPA. Actual prices come from the `product_price` table via `ProductPriceRepository`.
- **Price display order**: always use `discountedPrice || actualPrice || price || 0`. Never assume both fields are present.
- **Two price sources that can diverge**: `stock_master` batch prices = purchase/cost price (can be ₹50000 for a product selling at ₹25999). `product_price` table = admin-configured selling price. **`product_price` is always authoritative.** `stock_master` batch price should only be used as last-resort fallback, never as primary.
- **`in_stock` check**: use `variant?.in_stock === false` (explicit false). `!variant.in_stock` is wrong — `undefined` means unknown, `false` means confirmed out of stock.

### Cart

- **Cart enrichment on cold load**: `ViewCartPage.jsx` dispatches `fetchAllActiveProducts()` on mount so the Redux store has variant pricing even when navigating directly to `/view-cart` without visiting home first.
- **Cart price source**: In cart enrichment, always use `cartItem.selling_price` (from cart API → `product_price` table) as primary. Never let `variant.discountedPrice` (from Redux store → `stock_master` batch price) override it. Correct order: `cartItem.selling_price → cartItem.price → variant.discountedPrice`.
- **Multi-UOM cart price lookup**: Products with multiple UOMs (e.g. Bag=₹4800, kg=₹250) share the same `productVariantId`. Backend price map must key as `variantId_uomName`; frontend variant lookup must match by both `productVariantId` AND `weight`. Using `variantId` alone returns the first UOM's price for all variants.
- **Dual cart system**: Zustand `useCartStore` manages local/guest cart in localStorage; Redux `cartSlice` manages the server-side cart via API. After login, sync with `dispatch(getCart())`.

### Orders & Auth

- **OTP not arriving**: backend must use `Msg91.sendMsg()` (not `sendOtpWithCountryCode`) to respect `smsindiahub_enabled` setting.
- **"Invalid Date" in order history**: backend sends Java 8+ timestamps like `"2026-05-09T23:41:40.135428+05:30[Asia/Kolkata]"`. Frontend `normalizeDateValue()` in `OrderHistoryPage.jsx` strips `[Asia/Kolkata]` and handles all ISO 8601 variants.
- **All orders show "PENDING" payment status**: correct for COD orders. Payment status is sourced live from DukanSarthi `sales.payment_status` — becomes "Paid" automatically once a receipt is added in DukanSarthi POS.
- **Header dropdown not showing for OTP users**: ecommerce OTP-login users have no `role_id`. Condition is `role_id !== 1 && role_id !== 3` (not `role_id === 2`).

### Routing

- **PrivateRoute reads from `localStorage`**: it reads `role_id` from `userDetails` in localStorage, not from Redux auth state.
- **Category page shows no products**: verify `product.category_id` belongs to company 5556 (not another tenant's category). SQL: `SELECT p.product_id, p.category_id, c.company_id FROM product p LEFT JOIN category c ON c.category_id = p.category_id WHERE p.company_id = 5556;`

## Dead Code (Do Not Extend)

| File | Reason |
|------|--------|
| `src/components/userpage/CheckoutComponent.jsx` | Not imported anywhere; uses broken DELETE cart API |
| `src/components/userpage/ViewCartPageV2.jsx` | Not imported anywhere; old version |

## Performance Patterns (Follow for New Work)

- **Component persistence**: keep frequently toggled components mounted but hidden (`style={{ display: 'none' }}`). Prevents image cache loss on tab switches. Do NOT use conditional render (`&&`) for toggled sections.
- **`dataFetched` flag**: use a boolean state flag to prevent re-fetching data when a component is hidden and re-shown.
- **Progressive loading**: separate boolean flags (`categoriesLoaded`, `productsLoaded`, `sectionsLoaded`) + skeleton placeholders per section.
- **Skeleton loaders**: use components from `src/components/common/SkeletonLoader.jsx` (`ProductCardSkeleton`, `CategoriesRowSkeleton`, `HomeSectionSkeleton`, etc.).
- **Image attributes**: `loading="lazy"` + `decoding="async"` + `fetchpriority="low"` + `onError` fallback on all product images.
- **Code splitting**: non-critical page components are `React.lazy()`-imported in `App.js` and wrapped with `<Suspense>`.

### Cart — Multi-UOM Products

- **Same `productVariantId` for different UOM options**: DukanSarthi models multiple UOM options (e.g. 1kg, 5kg Bag) as separate entries with the same `productVariantId` differing only by `weight`. Cart uniqueness must include `selected_weight`, not just `productVariantId`. Always send `selected_weight: variant.weight` in cart/add requests.
- **Variant modal key for multi-UOM**: In `CategoryProductsPage.jsx`, the variant modal uses `${product_id}_${weight}` as the cart key when weight is present — this matches what `fetchCartItems` stores. Do NOT use `variant_${productVariantId}` alone — both UOM entries would get the same key and overwrite each other.

## Deployment (Server `72.61.242.55`)

- **WAR deploy path**: Tomcat loads from `/opt/tomcat/webapps/ROOT.war`, **not** `/opt/dukansarthi/vyaparerp-2.0.1.war`. Always deploy to `/opt/tomcat/webapps/ROOT.war` and remove the expanded `/opt/tomcat/webapps/ROOT/` directory before restarting, otherwise Tomcat serves the old expanded copy.
  ```bash
  cp /opt/dukansarthi/vyaparerp-2.0.1.war /opt/tomcat/webapps/ROOT.war
  rm -rf /opt/tomcat/webapps/ROOT
  systemctl restart tomcat
  ```
- **Spring Data JPA derived method names**: Very long derived method names (e.g. `findByUserIdAndCompanyIdAndProductVariantProductVariantIdAndSelectedWeight`) can be silently mis-parsed. Use an explicit `@Query` JPQL annotation for any query that navigates more than one association level or has 4+ criteria.

## Backend (DukanSarthi)

- **`spring-boot:run` fails on Windows with `CreateProcess error=206`**: The 2960-file classpath exceeds the Windows 32KB command-line limit. Fix: package first (`.\mvnw.cmd package -DskipTests`), then run `java -jar target\vyaparerp-2.0.1.war`. The JAR manifest carries the classpath internally, bypassing the OS limit.
- **IntelliJ `url attribute not specified` on startup**: The "Active profiles" field in IntelliJ's Spring Boot run config overrides `application.properties`. If left blank it disables `application-local.properties` (which has `spring.datasource.url`). Set it to `local,proxy`.
- **PowerShell `2>&1` on native exe shows exit code 255**: PS 5.1 wraps stderr in ErrorRecord objects when using `2>&1` on native executables and sets `$?=false` even when the process succeeded. Omit `2>&1` — stderr is already captured automatically.
- **`@Transactional` on delivery agent GET endpoints**: do NOT add it. PostgreSQL marks the whole transaction aborted if any sub-query fails, poisoning subsequent reads. This is the same rule as all other read-only endpoints in `EcommerceAppController`.
- **Delivery agent JWT**: embeds `userFrontId` + `companyId` as custom claims. Use `jwtProvider.extractUserFrontId(token)` and `jwtProvider.extractCompanyIdFromDeliveryToken(token)` — do NOT use the standard `extractUsername` claim extraction for these fields.

See [dukansarthi.md](../dukansarthi.md) and `F:\dukansarthi\markdown\gotchas.md` for backend-specific pitfalls.
