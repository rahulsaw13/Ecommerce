# DukanSarthi — Complete System Guide

This document covers the full architecture, GUI flow, code flow, and everything you need to work on DukanSarthi from scratch.

---

## Table of Contents

1. [What Is DukanSarthi?](#1-what-is-dukansarthi)
2. [System Architecture](#2-system-architecture)
3. [Demo Credentials](#3-demo-credentials)
4. [GUI Tour — Every Screen](#4-gui-tour--every-screen)
5. [Authentication — How Login Works](#5-authentication--how-login-works)
6. [Core Data Model](#6-core-data-model)
7. [Backend Code Structure](#7-backend-code-structure)
8. [API Layers — Three Separate APIs](#8-api-layers--three-separate-apis)
9. [Module-by-Module Code Flow](#9-module-by-module-code-flow)
10. [Ecommerce Integration](#10-ecommerce-integration)
11. [How to Add a New Feature](#11-how-to-add-a-new-feature)
12. [Key Gotchas](#12-key-gotchas)

---

## 1. What Is DukanSarthi?

DukanSarthi (internally called **VyaparERP**) is a multi-tenant ERP SaaS for small retailers. One Spring Boot WAR serves hundreds of shops simultaneously. Each shop is a **company** (`user_front` table with `parent_id = NULL`). Sub-users (cashiers, managers, delivery agents) are rows in `user_front` with `parent_id` pointing to the company row.

It has three user-facing interfaces:

| Interface | Tech | URL | Who uses it |
|---|---|---|---|
| **ERP Web GUI** | JSP + jQuery (server-rendered) | `http://localhost:8070/` | Shop owners / managers |
| **MPOS Mobile App** | REST API consumed by a mobile app | `/api/mpos/*` | Cashiers on phones/tablets |
| **Ecommerce Storefront** | React SPA | `http://localhost:3000/` (separate repo) | End customers |

---

## 2. System Architecture

```
┌───────────────────────────────────────────────────────────────┐
│                    DukanSarthi Spring Boot WAR                │
│                   (F:\dukansarthi, port 8070)                 │
│                                                               │
│  ┌─────────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │  ERP Web GUI    │  │  MPOS API    │  │  Ecommerce API  │  │
│  │  /dashboard     │  │  /api/mpos/* │  │  /api/v1/       │  │
│  │  JSP + Session  │  │  JWT tokens  │  │  ecommerce/*    │  │
│  │  (form login)   │  │  (access_    │  │  (public + JWT) │  │
│  │                 │  │   token DB)  │  │                 │  │
│  └────────┬────────┘  └──────┬───────┘  └────────┬────────┘  │
│           │                  │                   │            │
│  ┌────────▼──────────────────▼───────────────────▼────────┐  │
│  │              Service Layer (Spring @Service)            │  │
│  └────────────────────────┬───────────────────────────────┘  │
│                           │                                   │
│  ┌────────────────────────▼───────────────────────────────┐  │
│  │     Repository Layer (Spring Data JPA + native SQL)    │  │
│  └────────────────────────┬───────────────────────────────┘  │
│                           │                                   │
└───────────────────────────┼───────────────────────────────────┘
                            │
              ┌─────────────▼─────────────┐
              │     PostgreSQL 17          │
              │  database: dukaansarthi_  │
              │  latest (local dev)        │
              │  user: postgres / root     │
              └───────────────────────────┘
```

```
React Ecommerce SPA (F:\Ecommerce_srimart, port 3000)
        │  REST via axios  (X-Tenant-Domain: localhost header)
        ▼
/api/v1/ecommerce/* endpoints in EcommerceAppController.java
        │  on order placement (background thread)
        ▼
EcommerceCheckOutApiController → creates DukanSarthi sales record
        │  when POS operator changes order status
        ▼
OnlineOrderStatusManagementController → syncs status back to ecommerce_orders
```

---

## 3. Demo Credentials

### ERP Web GUI (JSP)
**URL**: `http://localhost:8070/login`

| Field | Value |
|---|---|
| Username | `srirammart` (or your company username) |
| Password | Set during signup (BCrypt hashed in DB) |
| DB table | `user_front.user_name` + `user_front.password` |

> To reset a password via DB:  
> ```sql
> -- Generate BCrypt hash for "admin123" and update
> UPDATE user_front SET password = '$2a$10$...' WHERE user_name = 'srirammart';
> ```
> Use the `/signup` page to create a fresh company account.

### MPOS API (Mobile App)
**URL**: `POST http://localhost:8070/api/mpos/login`

```json
{
  "userName": "test",
  "token": "test12345678"
}
```

> `token` is NOT the password — it's a value from the `access_token` table.  
> Insert via: `INSERT INTO access_token (access_token, user_front_id) VALUES ('test12345678', <userId>);`

### Ecommerce Storefront (React)
**URL**: `http://localhost:3000/sign-in`

| Mode | Credentials |
|---|---|
| Phone + OTP | Enter registered phone → OTP sent to email (dev: check logs) |
| Email + Password | Email + password set at registration |
| Google Sign-In | Google OAuth (needs `REACT_APP_GOOGLE_CLIENT_ID` in `.env.local`) |
| Delivery Agent | Username + password (separate login tab in sign-in screen) |

**Admin panel**: `http://localhost:3000/login`  
| Field | Value |
|---|---|
| Admin username | Set in `user_front` with `role_id = 1` linked to ecommerce tenant |

---

## 4. GUI Tour — Every Screen

### 4.1 ERP Web GUI Screens

The ERP GUI is a classic server-rendered JSP application. After login you land on `/dashboard`.

```
/login                  → Login page (Spring Security form login)
/dashboard              → Main dashboard with charts and KPIs
/pos/new                → POS billing screen (point of sale)
/product                → Product list
/product/new            → Add product
/product/{id}           → Edit product
/purchase               → Purchase list
/purchase/new           → New purchase from supplier
/contact/CUSTOMER       → Customer master list
/contact/SUPPLIER       → Supplier master list
/receipt                → Payment receipts
/payment                → Payments made to suppliers
/report/salesregister   → Sales register report
/report/stockreport     → Stock report
/bank-cash              → Cash & bank accounts
/expense                → Expense tracker
/setting                → Company settings
/employee               → Staff management
/profile                → My profile, logo, industry
/userrole               → User roles and permissions
/financial-year         → Financial year management
/tax                    → GST tax slabs
/unitofmeasurement      → Units (kg, piece, litre, etc.)
/category-brand         → Category and brand master
/discount               → Discount rules
/paymentmaster          → Payment modes (cash, card, UPI, etc.)
```

**Navigation is role-driven**: the sidebar menu is built from `nav_menu_permission` → `nav_sub_menu` tables. Only menu items the user's role has permission for appear. This is set up in `/userrole` by admins.

### 4.2 MPOS Mobile App Screens

The mobile app calls REST endpoints at `/api/mpos/*`. Screens (from the API):

```
Login           → POST /api/mpos/login (token-based, not password)
Dashboard       → POST /api/mpos/dashboard/* (sales chart, top customers, etc.)
Products        → GET /api/mpos/products/?yearInterval=24
Categories      → GET /api/mpos/category/getallcategory
Brands          → GET /api/mpos/brands/getallbrand
Customers       → GET /api/mpos/contact/CUSTOMER/?page=1&length=10
Suppliers       → GET /api/mpos/contact/SUPPLIER/?page=1&length=10
New Sale (POS)  → POST /api/mpos/pos/savebill
Sales History   → GET /api/mpos/pos/allorders
Purchase        → GET /api/mpos/purchase/PURCHASE/
Reports         → GET /api/mpos/report/bestselling, /lowstock, etc.
Profile         → GET /api/mpos/profile/
Settings        → GET /api/mpos/setting/general
```

### 4.3 Ecommerce Storefront Screens (React)

```
/                   → HomePage (home sections + featured products)
/product/:id        → ProductDescription (product detail + add to cart)
/view-cart          → ViewCartPage (cart summary, qty control)
/payment            → PlaceOrderPage (address, delivery slot, COD/online)
/payment-confirmed  → PaymentConfirmed (success page)
/sign-in            → SignIn (phone OTP / email-password / Google / delivery agent)
/order-history      → OrderHistoryPage (past orders + live status)
/track-order        → TrackOrderPage

/login              → Admin login (role_id=1 users only)
/dashboard          → Admin panel (role_id=1)
/delivery-dashboard → Delivery agent panel (role_id=3)
```

---

## 5. Authentication — How Login Works

### 5.1 ERP GUI Login (Spring Security form login)

```
User → POST /login {username, password, hostName}
         │
         ▼
Spring Security → UserDetailsServiceImpl.loadUserByUsername(username)
         │  Queries: user_front JOIN user_role WHERE domain_name LIKE '%{hostName},%'
         │  Returns: UserDetails with roles (ROLE_ADMIN, ROLE_branch, etc.)
         ▼
BCryptPasswordEncoder.matches(inputPassword, storedHash)
         │
         ▼
CustomizeAuthenticationSuccessHandler.onAuthentication()
         │  Sets session attributes:
         │    session["companyId"]     = user_front.company_id (or user_front_id for companies)
         │    session["branchId"]      = user_front.user_front_id
         │    session["userId"]        = user_front.user_front_id
         │    session["financialYear"] = user_front.default_year_interval
         │    session["UserName"]      = user_front.user_name
         ▼
response.sendRedirect("/dashboard")  ← lands here after login
```

**Session is the authentication token** for all GUI requests. Every controller reads from `HttpSession`:
```java
long branchId = Long.parseLong(session.getAttribute("branchId").toString());
long companyId = Long.parseLong(session.getAttribute("companyId").toString());
```

### 5.2 MPOS Login (access_token based)

```
POST /api/mpos/login { "userName": "test", "token": "test12345678" }
         │
         ▼
UserRepository.getRecordByTokenAndUserName()
         │  SQL: SELECT user_front.* FROM user_front
         │        INNER JOIN access_token ON access_token.user_front_id = user_front.user_front_id
         │        WHERE user_name = ? AND access_token.access_token = ?
         │
         ▼  (validates against DB, not BCrypt password)
JwtProvider.generateJwtToken(username)  → JWT (HS512, 24h expiry)
         │
         ▼
Returns: { accessToken, refreshToken, user_details: { branchId, companyId, financialYear, ... } }
```

**All MPOS API requests** then send:
```
Authorization: Bearer <accessToken>
DOMAINNAME: localhost        ← required! Used to look up the user in user_front
```

`JwtAuthTokenFilter` reads DOMAINNAME header → looks up user → loads into `RequestUserDetails` → available via `Authentication` in controllers.

### 5.3 Ecommerce Storefront Login

**Mode 1 — Phone OTP:**
```
POST /user_dashboard/send_login_otp { phone: "9876543210" }
  → looks up EcommerceUser by phone → generates 6-digit OTP → stores in ecommerce_users.reset_otp
  → sends OTP via SMS or email

POST /user_dashboard/verify_login_otp { phone, otp }
  → validates OTP → returns { token, user_details, role_id }
  → frontend stores: localStorage["token"], localStorage["userDetails"], localStorage["role_id"]
```

**Mode 2 — Email/Password:**
```
POST /users/sign_in { email, password }
  → EcommerceUser lookup by email → BCrypt match
  → returns JWT token + user_details
```

**Mode 3 — Google OAuth:**
```
Google → ID token → POST /users/google_signin { token: "<google_id_token>" }
  → verifies with Google → creates/finds EcommerceUser → returns JWT
```

**Mode 4 — Delivery Agent:**
```
POST /delivery_agent/login { userName, password }
  → looks up user_front by domain → BCrypt match
  → returns delivery-agent JWT (contains userFrontId + companyId as custom claims)
  → frontend: role_id = 3 → redirects to /delivery-dashboard
```

---

## 6. Core Data Model

### Key Tables

```
user_front                    ← companies, branches, and users
  user_front_id PK
  company_id    FK→user_front  (NULL for top-level companies)
  parent_id     FK→user_front  (NULL for companies, points to branch/company for sub-users)
  user_name                    (unique login name per domain)
  password                     (BCrypt)
  name                         (shop/user display name)
  domain_name                  (comma-separated: "localhost,app.dukaansarthi,...")
  default_year_interval        (FK→financial_year, controls which year's stock shows)

user_role                     ← roles within a company (cashier, manager, owner, etc.)
  user_role_id PK
  userrole_name
  branch_id                   FK→user_front

user_role_new                 ← M2M: user_front ↔ user_role
  user_front_id
  user_role_id

nav_menu_permission           ← what each role can see/do
  nav_menu_permission_id PK
  user_role_id FK→user_role
  nav_sub_menu_id FK→nav_sub_menu
  nav_menu_action_id FK→nav_menu_action  (view/create/edit/delete)
  status                      (active/inactive)

product                       ← product master
  product_id PK
  product_name
  category_id FK→category
  company_id FK→user_front
  is_deleted

product_variants              ← SKUs (size/color/weight variations)
  product_variant_id PK
  product_id FK→product
  variant_name

product_price                 ← prices per variant (NOT on product_variants or product)
  product_price_id PK
  product_variant_id FK→product_variants
  mrp
  selling_price
  online_price                ← shown on ecommerce storefront

stock_master                  ← inventory levels
  stock_master_id PK
  product_variant_id FK→product_variants
  branch_id FK→user_front
  year_interval FK→financial_year
  quantity

contact                       ← customers and suppliers
  contact_id PK
  company_id FK→user_front
  contact_name
  contact_type                (CUSTOMER / SUPPLIER)
  contact_mobile

sales                         ← all invoices/bills (POS, ecommerce, etc.)
  sales_id PK
  company_id, branch_id FK→user_front
  contact_id FK→contact
  sales_no                    (bill number)
  total_amount
  payment_status              (Paid / Unpaid / Partial)
  order_status                (for online orders: Pending/Processing/Delivered)
  sales_type                  (SALES_POS / SALES_ECOMMERCE / etc.)

sales_items                   ← line items on each bill
  sales_items_id PK
  sales_id FK→sales
  product_variant_id FK→product_variants
  qty
  rate
  amount

receipt                       ← payments received (makes sales.payment_status = Paid)
  receipt_id PK
  sales_id FK→sales
  amount
  payment_mode                (Cash/Card/UPI/etc.)

purchase                      ← goods received from suppliers
  purchase_id PK
  contact_id FK→contact (supplier)
  company_id, branch_id
  total_amount

financial_year                ← year intervals for stock isolation
  financial_year_id PK
  year_interval               (e.g. 24 = FY 2024-25)
  from_date, to_date

access_token                  ← MPOS app tokens (not the same as JWT)
  access_token PK             (plain text token like "test12345678")
  user_front_id FK→user_front

ecommerce_tenants             ← maps domain → company/branch
  id PK
  ecommerce_domain            ("localhost", "shop.example.com")
  erp_domain
  company_id FK→user_front
  branch_id FK→user_front

ecommerce_users               ← storefront customer accounts
  id PK
  name, email, phone_number
  password                    (BCrypt)
  contact_id FK→contact       (links to DukanSarthi customer record)
  reset_otp                   (temporary OTP for phone login)

ecommerce_orders              ← storefront orders
  id PK
  order_id                    (human-readable "ORD-xxxx")
  company_id, branch_id
  ecommerce_user_id FK→ecommerce_users
  total_price
  order_status                (Pending/Processing/Shipped/Delivered)
  payment_status              (PENDING/PAID/FAILED)
  dukansarthi_sales_id FK→sales  (set after background sync)

ecommerce_cart_items          ← shopping cart (server-side, per user)
  id PK
  ecommerce_user_id FK→ecommerce_users
  product_variant_id FK→product_variants
  quantity
```

---

## 7. Backend Code Structure

```
F:\dukansarthi\src\main\java\com\croods\vyaparerp\
│
├── VyaparerpApplication.java          ← Spring Boot entry point
│
├── config/
│   ├── MultiHttpSecurityConfig.java   ← ALL Spring Security rules (3 filter chains)
│   ├── JwtProvider.java               ← JWT create/validate
│   ├── JwtAuthTokenFilter.java        ← MPOS JWT filter (reads DOMAINNAME header)
│   ├── CustomizeAuthenticationSuccessHandler.java  ← Post-login redirect + session setup
│   ├── SessionUtils.java              ← Session helpers
│   └── datasource/DatabaseConfig.java ← DB connection (master/slave routing)
│
├── controller/
│   ├── dashboard/DashboardController.java      ← /dashboard (GUI)
│   ├── product/ProductController.java          ← /product/* (GUI)
│   ├── sales/POSController.java                ← /pos/new (GUI billing)
│   ├── purchase/PurchaseController.java        ← /purchase/* (GUI)
│   ├── contact/ContactController.java          ← /contact/* (GUI customers/suppliers)
│   ├── report/ReportController.java            ← /report/* (GUI reports)
│   ├── employee/EmployeeController.java        ← /employee/* (GUI staff)
│   ├── setting/SettingController.java          ← /setting/* (GUI settings)
│   │
│   └── api/mpos/                              ← MPOS REST API controllers
│       ├── AuthenticationMposApiController     → /api/mpos/login, /refreshtoken
│       ├── DashBoardMposApiController          → /api/mpos/dashboard/*
│       ├── ProductMposApiController            → /api/mpos/products/*
│       ├── CategoryMposApiController           → /api/mpos/category/*
│       ├── ContactMposApiController            → /api/mpos/contact/{CUSTOMER|SUPPLIER}/*
│       ├── PosMposApiController                → /api/mpos/pos/* (savebill, allorders)
│       ├── PurchaseMposApiController           → /api/mpos/purchase/*
│       ├── ReportMposApiController             → /api/mpos/report/*
│       ├── ProfileMposApiController            → /api/mpos/profile/*
│       ├── SettingMposApiController            → /api/mpos/setting/*
│       ├── BankMposApiController               → /api/mpos/banks/*
│       ├── DiscountMposApiController           → /api/mpos/discount/*
│       ├── TaxMposApiController                → /api/mpos/taxes/*
│       └── ... (30+ more)
│
├── ecommerce/
│   ├── controller/EcommerceAppController.java  ← ALL storefront API endpoints
│   └── entity/
│       ├── EcommerceUser.java
│       ├── EcommerceOrder.java
│       ├── EcommerceCartItem.java
│       ├── EcommerceTenant.java
│       └── EcommerceHomeSection.java
│
├── service/                           ← Business logic (@Service beans)
│   ├── sales/SalesService.java        (+ SalesServiceImpl.java)
│   ├── product/ProductService.java
│   ├── contact/ContactService.java
│   ├── dashboard/DashboardApiService.java
│   └── ... (one per domain)
│
├── repository/                        ← Data access (Spring Data JPA)
│   ├── sales/SalesRepository.java
│   ├── product/ProductRepository.java
│   ├── stock/StockMasterRepository.java
│   ├── user/UserRepository.java
│   └── ... (one per table)
│
├── vo/                                ← JPA entities (@Entity = database tables)
│   ├── sales/SalesVo.java             → "sales" table
│   ├── product/ProductVo.java         → "product" table
│   ├── userfront/UserFrontVo.java     → "user_front" table
│   └── ...
│
└── dto/                               ← Data Transfer Objects (API request/response shapes)
    ├── sales/SalesPayload.java        ← ecommerce → DukanSarthi order sync
    └── ...
```

**JSP views** live in:
```
src/main/webapp/WEB-INF/view/
  dashboard/dashboard-new.jsp    ← main dashboard
  pos/pos-view.jsp               ← POS billing screen
  product/product-list.jsp       ← product list
  purchase/purchase-list.jsp
  report/report.jsp
  signup-login/login.jsp
  header/navigation.jsp          ← sidebar nav menu
  ...
```

---

## 8. API Layers — Three Separate APIs

### 8.1 ERP GUI API (Session-based)

These are JSP controller methods. They:
- Return `ModelAndView` (renders a JSP page) for page loads
- Return `ResponseEntity<?>` for AJAX calls from the JSP
- **Authentication**: Java `HttpSession` (set by Spring Security after form login)
- **Multi-tenancy**: `session.getAttribute("companyId")` / `session.getAttribute("branchId")`

Example pattern (GUI controller):
```java
@RequestMapping("/product")
public ModelAndView productList(HttpSession session) {
    long branchId = Long.parseLong(session.getAttribute("branchId").toString());
    long companyId = Long.parseLong(session.getAttribute("companyId").toString());
    
    List<ProductVo> products = productService.findByBranchId(branchId);
    ModelAndView view = new ModelAndView("product/product-list");
    view.addObject("products", products);
    return view;  // → renders product/product-list.jsp
}
```

### 8.2 MPOS REST API (JWT-based)

- Base path: `/api/mpos/*`
- **Authentication**: `Authorization: Bearer <JWT>` + `DOMAINNAME: <hostname>` headers
- **Multi-tenancy**: `RequestUserDetails` from `Authentication` object
- **Response format**: `ApiResponse { status: bool, message: String, data: Object }`

Example pattern (MPOS controller):
```java
@RestController
@RequestMapping("/api/mpos/products")
public class ProductMposApiController {

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse> productView(
            @PathVariable Long id,
            @RequestParam(defaultValue = "0") short financialYear,
            Authentication authentication) {
        
        long branchId = ((RequestUserDetails) authentication.getPrincipal()).getBranchId();
        long companyId = ((RequestUserDetails) authentication.getPrincipal()).getCompanyId();
        
        ProductVo product = productService.findById(id);
        return ResponseEntity.ok(new ApiResponse(true, "Product found", product));
    }
}
```

### 8.3 Ecommerce REST API (Public + JWT)

- Base path: `/api/v1/ecommerce/*`  
- **Tenant resolution**: `X-Tenant-Domain` header → `ecommerce_tenants` table → company/branch
- **Authentication**: Some endpoints public (product list, categories), others need ecommerce JWT
- **Response format**: raw JSON (not `ApiResponse` wrapper)

Example pattern (ecommerce controller):
```java
@RestController
@RequestMapping("/api/v1/ecommerce")
public class EcommerceAppController {

    @GetMapping("/categories")
    public ResponseEntity<?> getCategories(HttpServletRequest request) {
        EcommerceTenant tenant = resolveTenant(request);  // reads X-Tenant-Domain header
        List<CategoryVo> cats = categoryRepo.findByCompanyIdAndIsDeleted(tenant.getCompanyId(), 0);
        return ResponseEntity.ok(cats);
    }
    
    private EcommerceTenant resolveTenant(HttpServletRequest request) {
        String domain = request.getHeader("X-Tenant-Domain");
        return tenantRepo.findByEcommerceDomainOrErpDomain(domain, domain)
                .orElseThrow(() -> new RuntimeException("Tenant not found"));
    }
}
```

---

## 9. Module-by-Module Code Flow

### 9.1 POS Billing (Making a Sale)

**GUI flow:**
```
User opens /pos/new
  → POSController.newSales() loads page with: products, payment modes, prefix settings
  → JSP renders the billing screen (product search + cart table + payment section)
  → User adds items (AJAX to /product/list/datatable)
  → User selects customer (AJAX to /contact/getbyclienttype)
  → User clicks Save Bill
  → AJAX POST to /pos/saveddata
  → POSController.saveddata() → SalesService.saveSales(SalesVo)
  → Saves to: sales table + sales_items table + stock_master (decrements qty)
  → Returns bill number → JSP prints invoice
```

**MPOS API flow:**
```
POST /api/mpos/pos/savebill { items, contactId, paymentMode, ... }
  → PosMposApiController.savebill()
  → SalesService.saveSales(SalesVo)        ← same service as GUI
  → Returns { billNo, salesId, ... }
```

Both GUI and MPOS use the **same service layer** — only the controller and auth differ.

### 9.2 Products

**Adding a product (GUI):**
```
/product/new → ProductController.newProduct() → product/new.jsp
  → User fills name, category, variants, price, stock
  → POST /product/create
  → ProductController.createProduct()
  → ProductService.save(ProductVo)         → product table
  → ProductVariantService.save(variants)   → product_variants table
  → ProductPriceRepository.save(prices)   → product_price table
  → StockMasterRepository.save(stock)     → stock_master table
```

**Price gotcha**: `ProductVariantsVo.mrp` and `.sellingPrice` are `@Transient` — they're always 0 in JPA. Real prices come from `product_price` table. Always use `product_price.selling_price` for display.

**MPOS product list:**
```
GET /api/mpos/products/?yearInterval=24&page=1&length=10
  → ProductMposApiController.productList()
  → ProductService.findByBranchIdAndYearInterval(branchId, yearInterval, ...)
  → Joins: product + product_variants + product_price + stock_master WHERE year_interval = ?
  → Returns paginated list with stock quantities and prices
```

### 9.3 Purchase (Buying from Supplier)

**GUI flow:**
```
/purchase/new → PurchaseController.newPurchase()
  → User selects supplier (contact type=SUPPLIER) + adds items + sets price
  → POST /purchase/create
  → PurchaseService.save(PurchaseVo + PurchaseItemVos)
  → Saves: purchase + purchase_items tables
  → StockMasterRepository: INCREASES stock_master.quantity for each item
```

### 9.4 Reports

Reports in the GUI are rendered as JSP pages, loaded with data from the service layer. MPOS reports use `ReportMposApiController`.

**Date format**: Always `dd/MM/yyyy` (e.g., `"01/04/2026"`). The `Constant.DATE_FORMAT = "dd/MM/yyyy"`.

**Common report endpoints (MPOS API):**
```
GET /api/mpos/report/bestselling?startDate=01/04/2026&endDate=07/06/2026&page=0&length=10
GET /api/mpos/report/daywisesummary?date=07/06/2026
GET /api/mpos/report/lowstock?yearInterval=24
GET /api/mpos/report/billwisesalessummary?dateRange=01/04/2026,07/06/2026&page=0&length=10
POST /api/mpos/report/itemwisesalessummary { fromDate, toDate, yearInterval, page, length }
```

### 9.5 Dashboard

The dashboard aggregates live KPIs from multiple queries.

**GUI** (`/dashboard`):
```
DashboardController.dashboardNew(session)
  → Checks permission: MenuPermission.havePermission(session, "dashboard", "view")
  → Loads: today's sales total, product count, top customers, cash in hand
  → Renders: dashboard/dashboard-new.jsp (with charts via Chart.js)
```

**MPOS API** (separate calls, not one big endpoint):
```
POST /api/mpos/dashboard/getsalesdata     → today's sales total
POST /api/mpos/dashboard/getproductcount  → active product count
POST /api/mpos/dashboard/gettodaypayable  → outstanding payables
POST /api/mpos/dashboard/gettodayrecivalbledata → outstanding receivables
POST /api/mpos/dashboard/customercategory { typeDate } → customer type breakdown
POST /api/mpos/dashboard/getsalesChart { typeDate, channel } → sales trend chart
```

### 9.6 User/Permissions Management

```
/userrole → UserRoleController
  → Lists roles (user_role table)
  → Each role has permissions (nav_menu_permission table)
  → Permissions are: module × action (view/create/edit/delete)

/employee → EmployeeController
  → Manages staff under the company
  → Each employee links to a user_front row (their login account)
  → is_delivery_user = 1 → can be assigned delivery orders
```

### 9.7 Financial Year

DukanSarthi has a concept of **financial year intervals** that controls stock visibility:

```
financial_year table:
  financial_year_id | year_interval | from_date   | to_date
  ──────────────────────────────────────────────────────────
  24                | 24            | 2024-04-01  | 2025-03-31
  25                | 25            | 2025-04-01  | 2026-03-31
```

- `stock_master.year_interval` = `financial_year.financial_year_id`
- `user_front.default_year_interval` = which year the user sees by default
- **Bug pattern**: if `user_front.default_year_interval = 24` but stock is in year 25, stock shows as 0

---

## 10. Ecommerce Integration

### How the Storefront connects to DukanSarthi

Every storefront API call goes through `EcommerceAppController.java`. The controller resolves the tenant via `X-Tenant-Domain` header → looks up `ecommerce_tenants` → gets `company_id` + `branch_id` → queries DukanSarthi's own tables.

The ecommerce storefront does NOT have its own product/stock database. It reads directly from DukanSarthi's:
- `product` + `product_variants` + `product_price` → product catalog
- `stock_master` → stock availability
- `category` → categories

### Order Flow

```
Customer places order on React storefront
  1. POST /api/v1/ecommerce/orders/place_order
     → EcommerceAppController.placeOrder()
     → Creates EcommerceOrder (ecommerce_orders table) with payment_status=PENDING
     → Decrements cart (ecommerce_cart_items)
     
  2. Background thread (AsyncConfig):
     → EcommerceCheckOutApiController.insertSalesFromONLINEOrder()
     → Creates SalesVo in DukanSarthi (sales + sales_items tables)
     → Writes back: ecommerce_orders.dukansarthi_sales_id = new salesId
     → If this fails: order still succeeds, error logged as [ECOM-SYNC]

  3. Shop owner opens DukanSarthi POS → sees order in /pos/orderlist
     → Changes status (Processing → Shipped → Delivered)
     → POSController → OnlineOrderStatusManagementController
     → Syncs: ecommerce_orders.order_status + ecommerce_orders.payment_status

  4. Customer checks /order-history
     → GET /api/v1/ecommerce/orders/get_by_user
     → Returns live payment_status from SalesRepository.getPaymentStatusBySalesId()
```

### React Frontend Auth Flow

```
localStorage stores:
  "token"       → JWT from sign-in (ecommerce JWT)
  "userDetails" → { id, name, email, phone, role_id }
  "role_id"     → 1=admin, 3=delivery agent, null=customer

App.js routing logic:
  role_id === 1  → /dashboard/* (admin panel, React-rendered)
  role_id === 3  → /delivery-dashboard (delivery agent panel)
  null/undefined → storefront pages (/, /product, /view-cart, etc.)

PrivateRoute checks localStorage["token"] + localStorage["role_id"]
```

### Redux State (React)

| Slice | What it manages | Key thunks |
|---|---|---|
| `authSlice` | Login state, user details | `loginUser`, `googleSignIn`, `logoutUser` |
| `productSlice` | Product catalog, categories, home sections | `fetchAllActiveProducts`, `fetchAllCategories`, `fetchHomeSections` |
| `cartSlice` | Server-side cart | `getCart`, `addToCart`, `updateCartQuantity` |
| `orderSlice` | Order placement | `placeOrderFromCart` |
| `addressSlice` | Saved addresses | `fetchAddresses`, `addAddress` |

**Zustand** (`useCartStore.js`) handles guest cart (localStorage-backed, for users not logged in).

### API Client Usage

Two clients, both in `src/api/api.js`:

```js
// For public endpoints (no auth):
allApi.get("categories")              // GET /api/v1/ecommerce/categories
allApi.post("user_dashboard/...", {}) // POST /api/v1/ecommerce/user_dashboard/...

// For authenticated endpoints:
// allApiWithHeaderToken is a FUNCTION (not an axios instance)
allApiWithHeaderToken("cart", { qty: 1 }, "post")
allApiWithHeaderToken("orders/get_by_user", null, "get")

// Both automatically set: X-Tenant-Domain header
// allApiWithHeaderToken also sets: Authorization: Bearer {localStorage["token"]}
```

---

## 11. How to Add a New Feature

### Adding a new GUI page (ERP web)

1. **Create JSP** in `src/main/webapp/WEB-INF/view/mymodule/my-page.jsp`
2. **Create Controller** in `src/main/java/.../controller/mymodule/MyController.java`:
   ```java
   @Controller
   @RequestMapping("/mymodule")
   public class MyController {
       @GetMapping
       public ModelAndView list(HttpSession session) {
           long branchId = Long.parseLong(session.getAttribute("branchId").toString());
           // ... fetch data
           ModelAndView view = new ModelAndView("mymodule/my-page");
           view.addObject("data", data);
           return view;
       }
   }
   ```
3. **Add to nav menu**: Insert row in `nav_sub_menu` + `nav_menu_permission` (or via the UI at `/userrole`)
4. **Add security rule** in `MultiHttpSecurityConfig.java` if route needs special access

### Adding a new MPOS endpoint

1. **Create or extend** a controller in `controller/api/mpos/`
2. Use `@RestController @RequestMapping("/api/mpos/myfeature")`
3. Extract identity from `Authentication`:
   ```java
   long branchId = ((RequestUserDetails) authentication.getPrincipal()).getBranchId();
   ```
4. Return `ResponseEntity.ok(new ApiResponse(true, "message", data))`
5. Add rate limit if needed (optional): call `rateLimitService.checkRequestLimit(type, ...)`
6. Ensure the path is **public or protected** in `MultiHttpSecurityConfig.java` (MPOS paths need JWT filter chain)

### Adding a new Ecommerce API endpoint

1. Add method to `EcommerceAppController.java`
2. Call `resolveTenant(request)` first to get `company_id` + `branch_id`
3. Return raw `ResponseEntity<?>` (no `ApiResponse` wrapper for ecommerce)
4. Ensure path is in the `permitAll` list in `MultiHttpSecurityConfig` OR guarded by ecommerce JWT

### Adding a React storefront page

1. Create `src/components/userpage/MyPage.jsx`
2. Add route in `App.js` inside the `<Routes>` block:
   ```jsx
   <Route path="/my-page" element={<Suspense fallback={<div />}><MyPage /></Suspense>} />
   ```
3. Add constant in `src/constants/routesurl.js`: `MY_PAGE: "/my-page"`
4. Add API endpoint constant in `src/constants/apiurl.js` if needed
5. Use `allApi.get(API_CONSTANTS.MY_ENDPOINT)` or dispatch a Redux thunk

---

## 12. Key Gotchas

### Backend

| Gotcha | What happens | Fix |
|---|---|---|
| `@Transient` prices | `ProductVariantsVo.mrp/sellingPrice` are always 0 | Read from `product_price` table |
| Type erasure in JPA projections | `List<Map<String,String>>` from JPA gets `Long` at runtime → ClassCastException | Use `List<Map<String,Object>>` + `String.valueOf()` for conversion |
| `Map.of()` null rejection | `Map.of("key", null)` throws NPE in Java 11+ | Use `new HashMap<>()` instead for nullable values |
| `DOMAINNAME` header required | MPOS JWT filter reads `DOMAINNAME` (not `Host`) to find user | Always send `DOMAINNAME: localhost` header in MPOS API calls |
| `CommonApiException` → 404 | `@ResponseStatus(NOT_FOUND)` on this exception class means validation errors show as HTTP 404 | Handle in client code; don't confuse with real 404 |
| `@Transactional` on read endpoints | One sub-query failure poisons the whole Postgres transaction | Do NOT add `@Transactional` to read-only ecommerce endpoints |
| Financial year mismatch | Stock shows 0 if `user_front.default_year_interval` doesn't match `stock_master.year_interval` | Check both tables before blaming code |
| MPOS date format | All report dates use `dd/MM/yyyy` not `yyyy-MM-dd` | Pass `?date=07/06/2026` not `?date=2026-06-07` |

### Frontend

| Gotcha | What happens | Fix |
|---|---|---|
| `allApiWithHeaderToken` is a function | Calling `.post()` on it throws TypeError | Call as `allApiWithHeaderToken(url, data, 'post')` |
| Double API path prefix | `API_CONSTANTS` paths start with `api/v1/` but `baseURL` already has `/api/v1/ecommerce` → interceptor strips it | Check Network tab for `api/v1/ecommerce/api/v1/` double-prefix |
| `in_stock` check | `!variant.in_stock` is wrong if value is `undefined` | Use `variant?.in_stock === false` |
| OTP users have no `role_id` | OTP-based ecommerce users don't have `role_id` in localStorage | Condition is `role_id !== 1 && role_id !== 3` (not `role_id === 2`) |
| Component persistence pattern | `&&` conditional destroys mounted components, flushes image cache | Use `style={{ display: isVisible ? 'block' : 'none' }}` to keep mounted |
| `"Invalid Date"` in order history | Backend sends `"2026-05-09T23:41:40.135428+05:30[Asia/Kolkata]"` | Strip `[Asia/Kolkata]` suffix with `normalizeDateValue()` in `OrderHistoryPage.jsx` |

---

## Quick Reference — Where Things Live

| Task | File |
|---|---|
| ERP login logic | `config/CustomizeAuthenticationSuccessHandler.java` |
| ERP security rules | `config/MultiHttpSecurityConfig.java` |
| MPOS login | `controller/api/mpos/AuthenticationMposApiController.java` |
| MPOS JWT filter | `config/JwtAuthTokenFilter.java` |
| All ecommerce APIs | `ecommerce/controller/EcommerceAppController.java` |
| POS billing GUI | `controller/sales/POSController.java` + `view/pos/pos-view.jsp` |
| Product GUI | `controller/product/ProductController.java` |
| Order → DukanSarthi sync | `controller/api/vcom/EcommerceCheckOutApiController.java` |
| Stock queries | `repository/stock/StockMasterRepository.java` |
| Price data | `repository/product/ProductPriceRepository.java` |
| Navigation menu | `view/header/navigation.jsp` (data from `nav_menu_permission` table) |
| User entity | `vo/userfront/UserFrontVo.java` → `user_front` table |
| Sales entity | `vo/sales/SalesVo.java` → `sales` table |
| Business config | `F:\Ecommerce_srimart\src\config\srirammart.config.js` |
| React routes | `F:\Ecommerce_srimart\src\App.js` |
| Redux slices | `F:\Ecommerce_srimart\src\redux\slices\` |
| API endpoint constants | `F:\Ecommerce_srimart\src\constants\apiurl.js` |
| Route constants | `F:\Ecommerce_srimart\src\constants\routesurl.js` |
