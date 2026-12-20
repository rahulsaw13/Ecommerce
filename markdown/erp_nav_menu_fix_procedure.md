# ERP Nav Menu Fix Procedure

For when ecommerce menu items are missing or give "access denied" in DukanSarthi ERP sidebar.

## The two ecommerce nav menus

| nav_sub_menu_id | Title | URL | Parent |
|---|---|---|---|
| 97 | Online Order List | /report/pos/online | POS |
| 144 | Ecommerce | /setting/ecommerce | Configuration |

## DB: dukaansarthi_app_clone (on 72.61.242.55)

---

## Problem 1: Menu not visible in sidebar

**Root cause:** `nav_sub_menu.is_sub_menu = 0`  
JSP (`navigation.jsp` line 30) skips any item where `isSubMenu != 1`.

**Fix:**
```sql
UPDATE nav_sub_menu SET is_sub_menu = 1 WHERE nav_sub_menu_id IN (144, 97);
```

---

## Problem 2: Menu hidden for a specific company

**Root cause:** Company ID is in `nav_sub_menu.hide_company_id` (comma-separated list).  
Also check `show_company_id` — if non-empty, only listed companies see the item.

**Fix:** Remove the company_id from `hide_company_id` for the affected row.

---

## Problem 3: Access denied when clicking the menu

**Root cause:** `nav_sub_menu.type` doesn't match the Java constant.  
`SettingController` calls `MenuPermission.havePermission(session, Constant.ECOMMERCESETTING, VIEW)`  
where `Constant.ECOMMERCESETTING = "ecommercesetting"`.  
Server DB had `type = 'settingecommerce'` — mismatch → count = 0 → access denied.

**Fix:**
```sql
UPDATE nav_sub_menu SET type = 'ecommercesetting' WHERE nav_sub_menu_id = 144;
```

---

## IMPORTANT: After any DB fix

**User must log out and log back in.**  
Nav menus + permissions are loaded from DB into session at login time only.

---

## Diagnostic queries

```sql
-- Check both ecommerce menu entries
SELECT nav_sub_menu_id, title, menu_url, type, is_sub_menu, hide_company_id, show_company_id
FROM nav_sub_menu WHERE nav_sub_menu_id IN (144, 97);

-- Find user's role_id
SELECT uf.user_front_id, uf.user_name, uf.company_id, urn.user_role_id
FROM user_front uf
JOIN user_role_new urn ON urn.user_front_id = uf.user_front_id
WHERE uf.user_name = 'srirammart' AND uf.is_deleted = 0;

-- Check role has permission for the menu
SELECT COUNT(*) FROM nav_menu_permission WHERE user_role_id = 2 AND nav_sub_menu_id IN (144, 97);
```

---

## How permission system works

1. At login: `navMenuService.getNavSubMenu(userRoleId, companyId)` loads sub-menus into session as `NavSubMenuPermission`
2. Filters apply: `show_company_id` whitelist, `hide_company_id` blacklist
3. JSP renders only items where `isSubMenu == 1`
4. Page access: `MenuPermission.havePermission(session, type, VIEW)` → filters session list by `type` field → calls `countByTypeAndActionAndRole` SQL
5. If type mismatch between DB and Java constant → always returns 0 → access denied

---

## Wallet menu

No "wallet" nav_sub_menu entry exists. If needed, must INSERT into `nav_sub_menu` and add rows to `nav_menu_permission` for the role.
