# ERP Bug Fixes — Oct 28 2026

**Investigated on**: erp-dev.dukaansarthi.com  
**Status**: Code fixes applied (backend needs WAR rebuild; frontend JSP/JS changes need WAR rebuild too)

---

## Summary

| # | Bug | Root Cause | Fix Location | Status |
|---|-----|-----------|--------------|--------|
| 1 & 2 | T&C not printing on bills | Jasper template missing T&C binding | Jasper .jrxml (server-side) | Needs Jasper fix |
| 3 | POS Advance OTP: "Mobile number not found" | `contact.mob_no` blank for some customers | `ContactRepository.java` | **FIXED** |
| 4 | Sales estimates not loading in dropdown | `ewayBillNo === 0` filter blocks all non-DC results | `sales-function.js` | **FIXED** |
| 7 | Material Consumption edit form 404 | Missing `@PostMapping("/update/{id}")` route | `MaterialConsumptionController.java` | **FIXED** |
| 9 | Ecommerce admin panel "Access Denied" | API token lookup used `userId/branchId` instead of `corporateId` | `VcommerceAdminController.java` | **FIXED** |
| 10 | Ecommerce URL broken: `https://erp-dev./` | Empty domain in `ecommerce_tenants` table | DB fix needed | Needs DB fix |
| 11 | Tax edit button missing on most rows | `merchantId == 0` excludes company-created taxes | `general-setting.jsp` | **FIXED** |
| 12 | Extra charges delete button missing | Used `row.createdById` instead of `row.branchId` | `general-setting.jsp` | **FIXED** |
| 13 | Contact phone not mandatory | `phoneNoValidator` missing `notEmpty` rule | `contact-script.js` | **FIXED** |

---

## Bug Details & Fixes

---

### Bug 3 — POS Advance Payment OTP: "Mobile number not found"

**Symptom**: Sending OTP for advance payment in POS fails with "Mobile number not found" for some customers.

**Root cause flow**:
1. POS JS calls `sendOtpForAdvancepayment()` → `POST /pos/advancePaymentSendOtp`
2. `POSController.java` reads `contactId` from request
3. Calls `contactRepository.findCountryDialCodeAndMobNoByContactId(contactId)`
4. Query returns `mob_no` from `contact` table
5. If `mob_no` is blank/null, `customerMobile = ""` → service returns "Mobile number not found"

**Fix** — `F:\dukansarthi\src\main\java\com\croods\vyaparerp\repository\contact\ContactRepository.java` line ~1806:

```java
// Before:
@Query(value = "select country_dial_code_prefix as countryDialCodePrefix,mob_no as mobNo from contact where contact_id=?1", nativeQuery = true)

// After:
@Query(value = "select country_dial_code_prefix as countryDialCodePrefix, COALESCE(NULLIF(mob_no,''), whatsapp_no) as mobNo from contact where contact_id=?1", nativeQuery = true)
```

Falls back to `whatsapp_no` when `mob_no` is blank.

---

### Bug 4 — Sales Estimates Not Loading in "Select Estimate" Dropdown

**Symptom**: When creating a Sales Order and selecting a customer, the "Select Estimate" dropdown stays empty.

**Root cause**: In `findContactSales()` in `sales-function.js`, every item is filtered by `value.ewayBillNo === 0`. This condition is only meaningful for Delivery Challans (to exclude DCs that already have an e-way bill). For SALES_ESTIMATE, `ewayBillNo` may be `null` — `null === 0` is `false` → all estimates filtered out.

**Fix** — `F:\dukansarthi\src\main\resources\static\assets\script\sales\sales-function.js`:

```javascript
// Before:
if (value.ewayBillNo === 0) {  // Ensure only DCs with no e-way bill

// After:
if (type !== SALES_DC || value.ewayBillNo === 0) {  // For DCs: only ones with no e-way bill; other types: show all
```

---

### Bug 7 — Material Consumption Edit Form Returns 404

**Symptom**: Saving the edit form for a material consumption entry results in a 404 error.

**Root cause**: The edit JSP form at `material-consumption-edit.jsp` (line 383) posts to:
```
/materialconsumption/update/${consumption.consumptionId}
```
But `MaterialConsumptionController.java` has no `@PostMapping("/update/{id}")` endpoint — only `@PostMapping("/create")`.

**Fix** — `F:\dukansarthi\src\main\java\com\croods\vyaparerp\controller\materialconsumption\MaterialConsumptionController.java` (added before `@RequestMapping("/{id}")`):

```java
@PostMapping("/update/{id}")
public String updateConsumption(HttpSession session, @RequestParam Map<String, String> allRequestParams,
                                @ModelAttribute("consumption") MaterialConsumptionVo consumption,
                                @PathVariable("id") long id) throws IOException {
    return insertConsumption(session, allRequestParams, consumption);
}
```

Delegates to existing `insertConsumption` which handles both create and update via `consumptionId`.

---

### Bug 9 — Ecommerce Admin Panel "Access Denied"

**Symptom**: Navigating to `/vcommerce/admin/panel` shows "Access Denied" even for authorized users.

**Root cause**: `VcommerceAdminController.getvcomadminpage()` looked up the API token using `userFrontId`, `companyId`, `branchId` from session. For sub-users these differ from `corporateId`. The token is stored against `corporateId` (root company user). The `/vcommerce/banners` endpoint correctly uses `corporateId` — but `/admin/panel` was not updated.

**Fix** — `F:\dukansarthi\src\main\java\com\croods\vyaparerp\controller\vcommerce\VcommerceAdminController.java`:

```java
// Before:
long userFrontId  = Long.parseLong(session.getAttribute("userId").toString());
long companyId  = Long.parseLong(session.getAttribute("companyId").toString());
long branchId  = Long.parseLong(session.getAttribute("branchId").toString());
APITokenVo aPITokenVo = apiTokenService.findByUserFrontIdAndCompanyIdAndBranchIdAndIsDeleted(
        userFrontId, companyId, branchId, 0, Constant.CHANNEL_TYPE_VASYECOMMERCE);

// After:
Object corpIdObj = session.getAttribute("corporateId");
long corporateId = corpIdObj != null
        ? Long.parseLong(corpIdObj.toString())
        : Long.parseLong(session.getAttribute("companyId").toString());
APITokenVo aPITokenVo = apiTokenService.findByUserFrontIdAndCompanyIdAndBranchIdAndIsDeleted(
        corporateId, corporateId, corporateId, 0, Constant.CHANNEL_TYPE_VASYECOMMERCE);
```

---

### Bug 10 — Ecommerce URL Shows as `https://erp-dev./` (Broken Domain)

**Symptom**: In Settings > Integrations > Ecommerce, the website URL shows as `https://erp-dev./` with no domain.

**Root cause**: The `ecommerce_tenants` table has an empty `ecommerce_domain` for the erp-dev company. The URL is constructed as `https://${ecommerce_domain}/`.

**Fix** (DB fix, no code change):
```sql
UPDATE ecommerce_tenants 
SET ecommerce_domain = 'erp-dev.dukaansarthi.com'
WHERE erp_domain = 'erp-dev.dukaansarthi.com';
```

---

### Bug 11 — Tax Edit/Delete Buttons Missing for Company-Created Taxes

**Symptom**: In Settings > Tax, only one tax row (typically a system default) has Edit/Delete buttons. Company-created taxes have no action buttons.

**Root cause** — `general-setting.jsp` line ~6857:
```javascript
if(row.updatable && !row.global && row.merchantId == 0)
```
The condition `row.merchantId == 0` only passes for system-level taxes (no merchant). Company-created taxes have `merchantId = company_id`, so the buttons never render for them.

**Fix** — `F:\dukansarthi\src\main\webapp\WEB-INF\view\setting\general-setting.jsp`:

```javascript
// Before:
if(row.updatable && !row.global && row.merchantId == 0)

// After:
if(row.updatable && !row.global && (row.merchantId == 0 || row.merchantId == ${sessionScope.companyId}))
```

---

### Bug 12 — Extra Charges Delete Button Missing

**Symptom**: In Settings > Additional Charges, the Delete button is missing for most rows. Only certain rows show it.

**Root cause** — `general-setting.jsp` line ~6951:
```javascript
if("${additionalchargeIsDelete}" == 1 && "${sessionScope.branchId}" == row.createdById && row.isDeletable == 1)
```
The delete condition checks `row.createdById` (a user/contact ID) against `sessionScope.branchId` (a branch ID). These are different types — they'd only accidentally match. The edit condition correctly uses `row.branchId`.

**Fix** — `F:\dukansarthi\src\main\webapp\WEB-INF\view\setting\general-setting.jsp`:

```javascript
// Before:
if("${additionalchargeIsDelete}" == 1 && "${sessionScope.branchId}" == row.createdById && row.isDeletable == 1)

// After:
if("${additionalchargeIsDelete}" == 1 && "${sessionScope.branchId}" == row.branchId && row.isDeletable == 1)
```

---

### Bug 13 — Contact Form Phone Number Not Required

**Symptom**: A contact can be saved without entering a mobile number — no validation error is shown.

**Root cause**: `phoneNoValidator` in `contact-script.js` (used for all address phone fields) had no `notEmpty` rule. The `callback` validator returns `true` for empty values. So submitting with a blank phone passes validation.

**Fix** — `F:\dukansarthi\src\main\resources\static\assets\script\contact\contact-script.js`:

```javascript
// Before:
phoneNoValidator = {
    validators: {
        callback: { ... }

// After:
phoneNoValidator = {
    validators: {
        notEmpty: {
            message: 'Mobile number is required'
        },
        callback: { ... }
```

---

## Bugs Not Fixed (Requires Additional Work)

### Bug 1 & 2 — T&C Not Printing on Bills

**Status**: Needs Jasper template fix.

- T&C data IS saved in `sales_settings` table (`t&c_type = 1`, active)
- Problem: Jasper print templates don't include T&C binding — need to edit `.jrxml` files on server
- Location: `/opt/tomcat/webapps/ROOT/WEB-INF/classes/report/` on `72.61.242.55`
- Need to add a field that reads from `sales_settings.t_and_c` and render it in the template footer

---

## Deployment Steps

### Backend WAR (Java changes — Bugs 3, 7, 9)

```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17"
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests -q
# Then deploy WAR to server
```

WAR deploy procedure (Tomcat 10.1 BCEL workaround):
```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
systemctl stop tomcat
rm -rf /opt/tomcat/webapps/ROOT/*
cd /opt/tomcat/webapps/ROOT
jar xf /tmp/dukansarthi.war
systemctl start tomcat
```

### Frontend Static Files (JSP/JS changes — Bugs 4, 11, 12, 13)

Files changed:
- `src/main/resources/static/assets/script/sales/sales-function.js` (Bug 4)
- `src/main/resources/static/assets/script/contact/contact-script.js` (Bug 13)
- `src/main/webapp/WEB-INF/view/setting/general-setting.jsp` (Bugs 11, 12)

These are bundled in the WAR — deploy WAR to pick them up. No separate step needed.

### DB Fix (Bug 10)

```sql
-- Run on prod DB (dukaansarthi_latest):
UPDATE ecommerce_tenants 
SET ecommerce_domain = 'erp-dev.dukaansarthi.com'
WHERE erp_domain = 'erp-dev.dukaansarthi.com' AND (ecommerce_domain IS NULL OR ecommerce_domain = '');
```

---

## Files Changed

| File | Bug # | Change |
|------|-------|--------|
| `src/main/java/.../repository/contact/ContactRepository.java` | 3 | COALESCE mob_no with whatsapp_no |
| `src/main/resources/static/assets/script/sales/sales-function.js` | 4 | Fix ewayBillNo filter for non-DC types |
| `src/main/java/.../controller/materialconsumption/MaterialConsumptionController.java` | 7 | Add `@PostMapping("/update/{id}")` |
| `src/main/java/.../controller/vcommerce/VcommerceAdminController.java` | 9 | Use corporateId for token lookup |
| `src/main/webapp/WEB-INF/view/setting/general-setting.jsp` | 11, 12 | Tax merchantId condition; extra charges branchId fix |
| `src/main/resources/static/assets/script/contact/contact-script.js` | 13 | Add notEmpty to phoneNoValidator |
