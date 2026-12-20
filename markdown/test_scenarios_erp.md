# ERP Test Scenarios — erp-dev.dukaansarthi.com

**Company:** Gopalpur (company_id=6887, user_front_id=6893)  
**Login:** Gopalpur / 123456789  
**Date verified:** 2026-11-22

---

## 1. Login

| Step | Action | Expected |
|------|--------|----------|
| 1 | Go to `erp-dev.dukaansarthi.com/login` | DukanSarthi branded login form |
| 2 | Enter Gopalpur / 123456789 | Redirect to dashboard |
| 3 | Confirm year badge shows 2026-2027 | ✅ |

---

## 2. Product Management

### 2a. View Product
| Step | Action | Expected |
|------|--------|----------|
| 1 | Menu → Product → Product List | Product table loads |
| 2 | Click any product name | Product view page opens |
| 3 | Confirm Sub Category row visible | "Fragrance & Talc" or similar shown |

> **Requires Fix 7:** `company_setting` row for branch_id=6893, type=productdescriptionsinfo, value=1

### 2b. Edit Product
| Step | Action | Expected |
|------|--------|----------|
| 1 | Product list → click product | View page |
| 2 | Navigate to `/product/{id}/edit` | Edit form loads (NOT `/product/edit/{id}` — that 404s) |
| 3 | Change a field (e.g. Expiry Days) | Form shows updated value |
| 4 | Click Save | Redirects to view page; value updated |

---

## 3. POS Billing

| Step | Action | Expected |
|------|--------|----------|
| 1 | Menu → POS → POS New | Billing screen at `/pos/new` |
| 2 | Search product in item field | Dropdown shows product with MRP\|Selling price |
| 3 | Select product | Adds to bill with qty 1 |
| 4 | Click Cash & Print (`#cashandprintbtn`) | Cash modal appears with tendered amount |
| 5 | Click Save Cash (`#SaveCashFromtendered_btn`) or left-to-right variant | "Order successfully submitted" toast |
| 6 | Confirm bill in Report → POS | New bill (ORD-xxxxx) in list |

---

## 4. Online Order Processing

### 4a. View Orders
| Step | Action | Expected |
|------|--------|----------|
| 1 | Report → POS → Online | Online Order List at `/report/pos/online` |
| 2 | Confirm orders visible | List with ONLINE1, ONLINE2... |
| 3 | Click order number | Detail page at `/pos/{salesid}` |

### 4b. Change Order Status (Bulk)
| Step | Action | Expected |
|------|--------|----------|
| 1 | Check one or more order checkboxes | "Selected N Invoice" counter shown |
| 2 | Click "Change Status" button | Modal appears with status dropdown |
| 3 | Select "In progress" or "Cancelled" | Dropdown updates |
| 4 | Click Save | Modal closes; status badge updates (blue=IN PROGRESS, red=CANCELLED) |

**Note:** Only "In progress" and "Cancelled" available. No "Accept" in bulk modal.

**Note:** `saveOnlineSalesStatus()` only works from list page. On detail page `#salesid` is empty → silent fail.

---

## 5. Ecommerce Setting → Delivery Charges

> **Requires Fix 6:** Remove 6887 from `nav_sub_menu.hide_company_id` for nav_sub_menu_id=82 + fresh login

| Step | Action | Expected |
|------|--------|----------|
| 1 | Log out and log back in | Fresh session (permissions cached at login) |
| 2 | Menu → Configuration → Ecommerce Setting | Setting tabs visible |
| 3 | Click "Delivery Charges" tab | Tab content loads |
| 4 | Click "New Delivery Charge" | Modal opens |
| 5 | Fill: From=0, To=500, Charge=60 | Fields populated |
| 6 | Click Save | Modal closes; entry in list |
| 7 | Confirm entry shows Active status | ✅ |

---

## 6. Known Issues / Not Tested

| Item | Status | Notes |
|------|--------|-------|
| Purchase List | ⚠️ Access Denied | Gopalpur user role lacks permission (expected) |
| Online order detail page status change | ❌ Not working | `saveOnlineSalesStatus()` reads `#salesid` (empty on detail page) |
| Delivery agent assignment | Not tested via ERP UI | No "Assign Agent" button found on online order detail; requires backend/DB assignment |
| Stock transfer | Not tested end-to-end | List page loads but transfer not submitted |

---

## Page Load Status (all verified 2026-11-22)

| Page | URL | Status |
|------|-----|--------|
| Dashboard | `/dashboard` | ✅ |
| Ecommerce Setting | `/setting/ecommerce` | ✅ |
| Online Order List | `/report/pos/online` | ✅ |
| Product List | `/product` | ✅ |
| Order List (POS) | `/report/pos` | ✅ |
| POS New | `/pos/new` | ✅ |
| Stock | `/product/stock` | ✅ |
| Category/Brand | `/categorybrand` | ✅ |
| Contact | `/contact` | ✅ |
| Sales Register | `/salesregister` | ✅ |
| New Stock Transfer | `/stocktransfer/new` | ✅ |
| Supplier Bill | `/purchase/bill` | ✅ |
| Price Master | `/report/stockmasterprice` | ✅ |
