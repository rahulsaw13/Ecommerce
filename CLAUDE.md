# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Knowledge Wiki** (load on demand, not auto-loaded): `.claude/wiki/` — architecture, backend integration, gotchas & debugging.

## Commands

```bash
npm start                # Dev server (port 3000)
npm run build:prod       # Production build (requires .env.production)
npm run build:local      # Build with .env.local
npm test                 # Run test suite
```

### Backend (DukanSarthi) — WAR deploy only
`spring-boot:run` fails on Windows (classpath too long). Always use WAR:
```powershell
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests          # ~4-5 min
# then SCP to server + systemctl restart tomcat
```
**IntelliJ**: Active profiles = `local,proxy` (otherwise `application-local.properties` never loads).  
**DB**: PostgreSQL, database = `dukaansarthi_latest`, user = `postgres`, password = `root`  
**Prod server**: `72.61.242.55` | SSH key: `~/.ssh/server_72_61_242_55` | WAR path: `/opt/tomcat/webapps/ROOT.war`  
**Old server `31.97.207.15`: DO NOT TOUCH.**

## Environment Setup

`.env.local` keys:
- `REACT_APP_BASE_URL` — dev: `http://localhost:8070`. **Leave unset in `.env.production`** (multi-tenant).
- `REACT_APP_GOOGLE_MAPS_API_KEY`, `REACT_APP_GOOGLE_CLIENT_ID`, `REACT_APP_UPI_ID`, `REACT_APP_UPI_MERCHANT_NAME`

## Critical Gotchas

- **Prices = 0**: `ProductVariantsVo.mrp`/`sellingPrice` are `@Transient` — always 0. Real prices from `product_price`. Priority: `discountedPrice || actualPrice || price || 0`.
- **Cart prices**: use `cartItem.selling_price` first, NOT `variant.discountedPrice` (can be purchase cost).
- **`in_stock` check**: use `variant?.in_stock === false` (explicit false). `!variant.in_stock` is wrong.
- **Double URL**: `API_CONSTANTS` paths start `api/v1/` but `baseURL` already has `/api/v1/ecommerce`. Check Network tab for double-prefix.
- **`allApiWithHeaderToken`** is a function — call as `allApiWithHeaderToken(url, data, 'post')`, not `.post()`.
- **`@Transactional` on read-only endpoints**: do NOT add — one sub-query failure poisons the whole PG transaction.
- **`columnDefinition` in JPA**: only affects DDL. Always pair `= 0` / `= "PENDING"` in Java field declaration too.
- **Multi-UOM products**: match on both `productVariantId` AND `weight` — same variant ID for different pack sizes.
- **`SHOP_INFO` coords are swapped**: `SHOP_INFO.longitude` holds actual latitude, `.latitude` holds actual longitude. Do not "fix" this.
- **API params are exact**: `user_id` not `userId`; `phone` not `phone_number`; `latitude`/`longitude` not `lat`/`lng`.
- **ecommerce OTP users have no `role_id`**: use `role_id !== 1 && role_id !== 3`, not `role_id === 2`.
- **"Invalid Date"**: backend timestamps have `[Asia/Kolkata]` suffix — `normalizeDateValue()` strips it.
- **Delivery agent JWT**: use `extractUserFrontId()` / `extractCompanyIdFromDeliveryToken()`, not `extractUsername`.
- **Component persistence**: use `style={{ display: 'none' }}` not `&&` — `&&` destroys image cache.

## Dead Code (do not extend)
- `CheckoutComponent.jsx`, `ViewCartPageV2.jsx`, `DeliveryOrderDetailsNew.jsx` — not imported anywhere.

## Quick Reference — Where Things Live

| What | File(s) |
|------|---------|
| Product listing / stock | `HomePage.jsx`, `CategoryProductsPage.jsx`, `ProductsPage.jsx` |
| Product card UI | `components/common-sections/ProductCardSection.jsx` |
| Cart | `cartSlice.js`, `ViewCartPage.jsx` |
| Order placement | `PlaceOrderPage.jsx`, `orderSlice.js` |
| Order → DukanSarthi sync | `EcommerceCheckOutApiController.insertSalesFromONLINEOrder` |
| All ecommerce API endpoints | `ecommerce/controller/EcommerceAppController.java` |
| Stock queries | `StockMasterRepository.java` |
| Auth / login | `SignIn.jsx`, `authSlice.js`, `EcommerceAppController` |
| Delivery agent | `SignIn.jsx` (`isDeliveryMode`), `EcommerceAppController` (`/delivery_agent/*`) |
| Business config | `src/config/srirammart.config.js` |
| Route constants | `src/constants/routesurl.js` (`ROUTES_CONSTANTS`) |
| API base URL / headers | `src/api/api.js` |
| API endpoint constants | `src/constants/apiurl.js` (`API_CONSTANTS`) |
| Location picker | `LocationPickerPopup.jsx`, `src/services/locationService.js` |
| Tenant → company mapping | `ecommerce_tenants` DB table |
| Per-tenant branding | `companySlice.js`, `useCompanyInfo()` hook |
| Admin theme color | `src/utils/themeUtils.js` |
| Banner management | `Banner/BannerList.jsx` |

## Wiki & Reference Docs (load on demand)

| Topic | Load |
|-------|------|
| Frontend architecture, state, path aliases, styling | `.claude/wiki/architecture.md` |
| API clients, multi-tenant, branch stock, deployment | `.claude/wiki/backend_integration.md` |
| Debugging patterns, extended gotchas, performance | `.claude/wiki/gotchas_and_debugging.md` |
| Full API endpoint reference | `markdown/api_clients.md` |
| Delivery agent flow | `markdown/delivery_agent.md` |
| Payment status lifecycle | `markdown/PAYMENT_STATUS_FLOW.md` |
| Admin → DukanSarthi sync | `markdown/session_admin_sync.md` |
| Add new domain to prod | `markdown/new_domain_setup.md` |
| New ERP subdomain tenant (script + signup API) | `markdown/session_oct2_2026_erp_tenant_onboarding.md`, `scripts/new_erp_tenant.sh` |
| Full changelog | `markdown/CHANGES.md` |
| All production DB changes | `markdown/session_aug1_2026_db_fixes.sql` |
| DukanSarthi backend guide | `markdown/dukansarthi_complete_guide.md` |
| New server provisioning | `NEW_SERVER_SETUP.md` |
