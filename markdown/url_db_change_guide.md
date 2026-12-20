# URL & DB Name Change Reference — Ecommerce_srimart

## Context
When deploying the React ecommerce frontend to a new server or pointing it at a different
DukanSarthi backend, there are specific files in `F:\Ecommerce_srimart` that must be updated.
Two files also have the API base URL hardcoded (bypassing the env var), which causes builds
to always hit `localhost:8070` regardless of what `.env` says.

---

## 1. Env Files — Change URL Here First

| File | Variable | Current Value | What to Change |
|------|----------|---------------|----------------|
| `.env.local` | `REACT_APP_BASE_URL` | `http://localhost:8070` | New backend URL for local dev |
| `.env.production` | `REACT_APP_BASE_URL` | `http://144.24.159.26:8070` | New backend URL for `npm run build:prod` |

> **CRA priority**: `.env.local` overrides `.env.production`. For a prod build on a server,
> update `.env.local` on that server OR delete it so `.env.production` wins.

---

## 2. Hardcoded URL Files — Must Fix in Code (env var has no effect here)

### File 1: `src/services/api.js` — line 21
```js
// CURRENT (hardcoded — ignores REACT_APP_BASE_URL)
const API = axios.create({
  baseURL: "http://localhost:8070/api/v1/ecommerce",
});

// FIX
const API = axios.create({
  baseURL: (process.env.REACT_APP_BASE_URL || "http://localhost:8070") + "/api/v1/ecommerce",
});
```

### File 2: `src/components/userpage/ViewCartPage.jsx` — lines 250 and 282
```js
// CURRENT line 250 (hardcoded)
fetch(`http://localhost:8070/api/v1/ecommerce/addresses?user_id=${userDetails.id}`, ...)

// FIX
fetch(`${process.env.REACT_APP_BASE_URL || "http://localhost:8070"}/api/v1/ecommerce/addresses?user_id=${userDetails.id}`, ...)

// CURRENT line 282 (hardcoded)
fetch(`http://localhost:8070/api/v1/ecommerce/addresses/${addressId}`, ...)

// FIX
fetch(`${process.env.REACT_APP_BASE_URL || "http://localhost:8070"}/api/v1/ecommerce/addresses/${addressId}`, ...)
```

> Note: `src/api/api.js` is already correct — it uses `process.env.REACT_APP_BASE_URL` with fallback.
> `src/components/delivery-agent/DeliveryOrderDetails.jsx` is also already correct.

---

## 3. DB Name Change (Backend — `F:\dukansarthi`, not frontend)

The React frontend has no DB connection. DB name is set only in the backend.

| File | Line to Change |
|------|----------------|
| `F:\dukansarthi\src\main\resources\application-local.properties` | `spring.datasource.url=jdbc:postgresql://localhost:5432/dukaansarthi_latest` |
| `F:\dukansarthi\src\main\resources\application-prod.properties` | `spring.datasource.url=jdbc:postgresql://<host>:5432/dukaansarthi_latest` |
| Server: `/etc/default/tomcat10` | `-Dspring.datasource.url=jdbc:postgresql://localhost:5432/dukaansarthi_latest` |
| Server: `/opt/tomcat/bin/setenv.sh` | `-Dspring.datasource.url=jdbc:postgresql://localhost:5432/dukaansarthi_latest` |
| Server princedemo: `/var/lib/tomcat10/webapps_princedemo/ROOT/WEB-INF/classes/application-prod.properties` | `spring.datasource.url=jdbc:postgresql://31.97.207.15:5432/dukaansarthi_app_clone` |

Change `dukaansarthi_latest` (or `dukaansarthi_app_clone`) to the new DB name everywhere above.

---

## 4. Tenant Domain — Use `window.location.hostname` (already fixed)

The `X-Tenant-Domain` header tells the backend which tenant row to look up in `ecommerce_tenants`.
It was previously hardcoded to `"localhost"` in 4 places. **All 4 are now fixed** to use
`window.location.hostname` so the domain is automatically correct for any deployment.

### Files changed (both locally and on server):

**`src/api/api.js`** — 3 places:
```js
// BEFORE (all 3 hardcoded)
"X-Tenant-Domain": "localhost"

// AFTER
const TENANT_DOMAIN = typeof window !== "undefined" ? window.location.hostname : "localhost";
"X-Tenant-Domain": TENANT_DOMAIN   // used in allApi, _authAxios, and allApiWithHeaderToken
```

**`src/services/api.js`** — 1 place (interceptor, line 30):
```js
// BEFORE
config.headers["X-Tenant-Domain"] = "localhost";

// AFTER
config.headers["X-Tenant-Domain"] = typeof window !== "undefined" ? window.location.hostname : "localhost";
```

> **Watch out**: When fixing `services/api.js` with a Python `str.replace`, the FIRST match is
> the commented-out block (line 9), not the active interceptor (line 30). Always fix by line number,
> not by string search.

### `ecommerce_tenants` DB table must have a matching row:
```sql
-- The ecommerce_domain must match the hostname the browser uses
INSERT INTO ecommerce_tenants (ecommerce_domain, erp_domain, company_id, branch_id, created_on, modified_on)
VALUES ('ecommercetest.dukaansarthi.com', 'princedemo.dukaansarthi.com', 6903, 6903, NOW(), NOW());
```

Current rows on `dukaansarthi_app_clone`:
| id | ecommerce_domain | erp_domain | company_id |
|----|-----------------|-----------|------------|
| 1 | ecommercetest.dukaansarthi.com | princedemo.dukaansarthi.com | 6903 |
| 3 | localhost | localhost | 6903 |

---

## 5. Build & Deploy Steps (after making changes)

```bash
# 1. Update .env.local or .env.production with new URL
# 2. Fix services/api.js and ViewCartPage.jsx (if not done)
# 3. Clear webpack cache (MANDATORY — CRA caches aggressively)
rm -rf node_modules/.cache
# 4. Build
npm run build:prod          # uses .env.production
# OR for server with .env.local set:
npm run build               # uses .env.local
# 5. CLEAN deploy — remove old static files first to avoid stale JS chunks
rm -rf /var/www/html/<webroot>/*
cp -r build/* /var/www/html/<webroot>/
```

> **Important**: Always `rm -rf` the web root before deploying. Using `cp -r build/*` without
> cleaning first leaves old `main.*.js` files on disk. The browser loads whichever `main.*.js`
> is referenced in `index.html` — but old chunks can cause confusing bugs and waste disk space.

---

## Summary — Complete Checklist

### Frontend (`F:\Ecommerce_srimart`)
- [ ] `.env.local` → update `REACT_APP_BASE_URL`
- [ ] `.env.production` → update `REACT_APP_BASE_URL`
- [ ] `src/services/api.js` line 21 → fix hardcoded `baseURL` to use `process.env.REACT_APP_BASE_URL`
- [ ] `src/services/api.js` line 30 → fix interceptor `X-Tenant-Domain` to use `window.location.hostname`
- [ ] `src/api/api.js` → add `TENANT_DOMAIN = window.location.hostname`, use in all 3 `X-Tenant-Domain` spots
- [ ] `src/components/userpage/ViewCartPage.jsx` lines 250, 282 → fix hardcoded fetch URLs
- [ ] `rm -rf node_modules/.cache` before rebuilding
- [ ] `rm -rf /var/www/html/<webroot>/*` before deploying (clean deploy)

### Backend (`F:\dukansarthi`)
- [ ] `src/main/resources/application-local.properties` → update `spring.datasource.url` DB name
- [ ] `src/main/resources/application-prod.properties` → update `spring.datasource.url` DB name
- [ ] Server `/etc/default/tomcat10` or `setenv.sh` → update `-Dspring.datasource.url`

### Database
- [ ] `ecommerce_tenants` table → insert row with `ecommerce_domain = <browser hostname>`, correct `company_id` + `branch_id`

---

## 6. Known Gotchas (lessons learned)

| Symptom | Root Cause | Fix |
|---------|-----------|-----|
| Build ignores `.env.production` changes | `.env.local` has higher priority and overrides it | Delete or update `.env.local` on the server |
| Build still shows old URL after env update | Webpack cache | `rm -rf node_modules/.cache` |
| `cart/add` returns 403 in browser, 200 from curl | `services/api.js` interceptor sending `X-Tenant-Domain: localhost` — resolves to wrong/missing tenant | Fix line 30 in `services/api.js` to use `window.location.hostname` |
| Python `str.replace` on `services/api.js` fixes the comment, not the active line | Both comment and active line contain the same string; `replace(str, n, count=1)` hits the comment first | Fix by iterating lines and skipping lines starting with `//` |
| Old JS chunks served after deploy | `cp -r build/*` doesn't remove old `main.*.js` files | `rm -rf <webroot>/*` before copying |
| `ecommerce_tenants` not found for domain | Tenant row missing for the new hostname | Insert row: `INSERT INTO ecommerce_tenants ... VALUES ('<hostname>', ...)` |
