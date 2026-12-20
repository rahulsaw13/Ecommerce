# Task Planning Guide — How to Approach Any Feature or Fix

Follow these steps in order before writing a single line of code.
Skipping steps leads to wrong assumptions, broken edits, and wasted time.

---

## The 5-Step Process

---

### Step 1 — Understand the Request Clearly

Before doing anything, answer these questions:

- What is the user experiencing? (the symptom)
- What should happen instead? (the expected behaviour)
- Is this a bug fix, a new feature, or a config change?
- Which system is affected — frontend only, backend only, or both?
- Is there an error message or log? Read it carefully.

**Do not assume the cause. State the symptom first.**

---

### Step 2 — Check the Existing Flow

Trace the full data path from UI to database and back.

**For a frontend issue:**
1. Find the component file in `src/components/`
2. Find the API call it makes (`allApi.get(...)` or Redux thunk)
3. Check the Redux slice if state is involved
4. Check the API response shape (what fields come back)

**For a backend issue:**
1. Identify the controller by URL (check `@RequestMapping` annotations)
2. Read the method — what does it query? What does it return?
3. Check the repository query (native SQL or JPQL)
4. Check the entity / VO fields — are types correct?

**For a database issue:**
1. Run the query manually in psql or a DB tool
2. Check column types with `\d tablename`
3. Check for missing columns, wrong values, or null data

**Key places to check:**
- Ecommerce API: `EcommerceAppController.java`
- Sales creation: `EcommerceCheckOutApiController.java`
- POS views: `POSController.java` + `pos-view.jsp`
- Stock queries: `StockMasterRepository.java`
- Frontend auth: `authSlice.js` + `SignIn.jsx`
- Frontend orders: `orderSlice.js` + `PlaceOrderPage.jsx`

---

### Step 3 — Identify What Needs to Change

Write out (mentally or in a comment) exactly what will change:

- Which files need editing?
- What is being added vs. what is being modified?
- Does the change require a new DB column?
- Does data need to flow through multiple layers?
  (frontend → API body → backend controller → DTO → service → DB)

**Red flags that mean the scope is bigger than it looks:**
- A field exists in the UI but is never sent to the API
- An API field is received but never saved to the DB
- A DB column exists but is never populated
- A method returns the wrong Java type for what the DB actually returns

---

### Step 4 — Plan the Change Layer by Layer

Map out every layer that needs to change, top to bottom:

```
UI Component
   ↓
Redux Thunk / API call
   ↓
Backend Controller (@PostMapping / @GetMapping)
   ↓
DTO / Payload class (if new field is needed)
   ↓
Service method (if business logic exists)
   ↓
Repository query (if DB access changes)
   ↓
Database (if new column or table is needed)
```

Write the plan in plain language before touching any file.
Example:
> "Need to pass `order_type` from PlaceOrderPage → orderSlice →
> /orders/place_order endpoint → SalesPayload.orderType →
> insertSalesFromONLINEOrder → salesVo.setOrderType()"

---

### Step 5 — Execute in the Right Order

Always make changes bottom-up or top-down consistently:

**Recommended order for new features (bottom-up):**
1. Database — add columns if needed
2. Repository — add/fix queries
3. DTO / Payload — add new fields
4. Backend controller — read new input, set on VO/DTO
5. Service / checkout layer — pass through to save
6. Redux slice — add new field to API body
7. UI component — add field to state and dispatch

**Recommended order for bug fixes:**
1. Reproduce the error (check logs, check network tab)
2. Find the exact line causing the error
3. Trace back to the root cause (not the symptom)
4. Fix the root cause first, not the symptom
5. Verify the fix didn't break adjacent behaviour

---

## Common Pitfalls to Avoid

| Pitfall | What to do instead |
|---|---|
| `@Transactional` on read-only endpoints | Remove it — one sub-query failure poisons the whole connection |
| `Short` return type for `MAX()` queries | Use `Integer` — JDBC returns Integer for MAX aggregates |
| Checking `!variant.in_stock` for out-of-stock | Use `variant.in_stock === false` — undefined ≠ false |
| Hard-coding prices from variant fields | Read from `product_price` table — variant prices are `@Transient` |
| Editing JSP files without checking exact indentation | Read the raw bytes first; JSP files use tab indentation |
| Passing `ecommerce_addresses.id` as `contact_address_id` | These are different tables with unrelated ID sequences |
| Making GET endpoints also `@PostMapping` | Keep HTTP methods correct — Spring MVC `/{id}` catches all GETs |
| Assuming tenant from session | Always call `resolveTenant(request)` — reads `X-Tenant-Domain` header |

---

## Quick Reference — Where Things Live

| What you want to change | Where to look |
|---|---|
| Product listing or stock display | `HomePage.jsx`, `CategoryProductsPage.jsx`, `ProductsPage.jsx` |
| Cart behaviour | `cartSlice.js`, `ViewCartPage.jsx` |
| Order placement | `PlaceOrderPage.jsx`, `orderSlice.js`, `EcommerceAppController.placeOrder` |
| Order → DukanSarthi sync | `EcommerceCheckOutApiController.insertSalesFromONLINEOrder` |
| Fields on the order DTO | `SalesPayload.java` |
| POS order detail page | `POSController.viewPos` + `pos-view.jsp` |
| Stock queries | `StockMasterRepository.java` |
| Login / auth | `SignIn.jsx`, `authSlice.js`, `EcommerceAppController` |
| Delivery agent login / orders | `SignIn.jsx` (`isDeliveryMode`), `EcommerceAppController` (`/delivery_agent/*`), `JwtProvider` |
| Google Sign-In config | `.env.local`, `application-local.properties` |
| Business config (fees, GST, store name) | `src/config/srirammart.config.js` |
| API base URLs and headers | `src/api/api.js` |
| Tenant to company mapping | `ecommerce_tenants` DB table |

---

## Template — Before Starting Any Task

Copy this checklist and fill it out mentally before coding:

```
TASK: <describe the task in one sentence>

SYMPTOM: <what the user sees or the error message>

ROOT CAUSE HYPOTHESIS: <why you think it's happening>

FILES TO CHECK FIRST:
  - [ ] <file 1>
  - [ ] <file 2>

LAYERS AFFECTED:
  - [ ] UI component
  - [ ] Redux / API call
  - [ ] Backend controller
  - [ ] DTO / Payload
  - [ ] Repository / DB query
  - [ ] Database schema

PLAN:
  1. <step 1>
  2. <step 2>
  3. ...

RISK / SIDE EFFECTS:
  - <anything that could break>
```

---
