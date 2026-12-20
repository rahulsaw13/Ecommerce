# Fix Log

All production and development fixes applied to the DukanSarthi / SriramMart stack.

---

## FIX-001 — JWT WeakKeyException: Admin & Delivery Agent Login 500

**Date:** 2026-06-01  
**Affected:** `princedemo.dukaansarthi.com` — admin login + delivery agent login  
**Symptom:** `POST /api/v1/ecommerce/users/admin_login` and `/delivery_agent/login` both returned `500 Internal Server Error`

### Root Cause

JJWT's `signWith(SignatureAlgorithm.HS512, key)` base64-decodes the secret string before using it as the raw key bytes. HS512 requires a minimum **512 bits (64 bytes)**. The old secret:

```
"ZmVkYWY3ZDg4NjQ0MTBhYWU4MzUyZGVmODQyNzc1M2U0ZWY5YmU1NDY3ODQ5MDIzY2Fh"
```

decoded to only **51 bytes = 408 bits** → `WeakKeyException` thrown on every login attempt.

### Why File Edits Did Not Work

Editing `WEB-INF/classes/application-prod.properties` on the server had no effect. Tomcat's classloader was reading properties **from inside the packed `ROOT.war`** (at `/var/lib/tomcat10/webapps/ROOT.war`), which still contained the old short key. File changes to the extracted directory are ignored when the WAR is present.

Confirmed with:
```bash
unzip -p ROOT.war WEB-INF/classes/application-prod.properties | grep mpos.app.jwtSecret
# returned old value even after file was edited
```

### Fix Applied

Added the new secret as a **JVM system property** in `/etc/default/tomcat10`:

```
JAVA_OPTS="-Djava.awt.headless=true -Dmpos.app.jwtSecret=XHCarm9gqM27tbEj6R0AJmixBT5NFiMKU7cXEGPlzVOUDq3YZ4xnf6nebF7vRHX/NWJSTb+t92DXQjbl2uughg== -Xms512m -Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+UseG1GC -Dorg.apache.jasper.compiler.Parser.STRICT_QUOTE_ESCAPING=false"
```

Spring Boot property priority: **JVM `-D` system properties beat everything** — including WAR-internal files. The new secret is 64 bytes = 512 bits, satisfying HS512's minimum.

Also updated the secret in all three local properties files to stay in sync (does not affect server until a new WAR is deployed):

- `F:\dukansarthi\src\main\resources\application-prod.properties` (line 293)
- `F:\dukansarthi\src\main\resources\application-local.properties` (line 293)
- `F:\dukansarthi\src\main\resources\application-live.properties` (line 324)

### Result

| Endpoint | Before | After |
|---|---|---|
| `POST /users/admin_login` | 500 WeakKeyException | 200 + JWT |
| `POST /delivery_agent/login` | 500 WeakKeyException | 200 + JWT |

**Working credentials:** username `test`, password `Admin@1234` (company 6903, `user_front_id` 6904)

---

## FIX-002 — BCrypt Password Hash Shell Variable Expansion

**Date:** 2026-06-01  
**Affected:** `user_front` table, user `test` (id 6904)  
**Symptom:** After setting the password via `psql` command line, login returned "Invalid username or password"

### Root Cause

BCrypt hashes contain `$` characters (`$2a$10$hSV...`). When passed inside a double-quoted string in a shell command or psql `-c "..."` argument, the shell expands `$2`, `$10`, `$h`, etc. as variables — all empty — corrupting the hash to a short garbage string.

### Fix Applied

Used a PostgreSQL heredoc with a **single-quoted delimiter** to prevent shell expansion:

```bash
psql -U postgres -d dukaansarthi_app_clone << 'ENDSQL'
UPDATE user_front SET password = '$2a$10$hSVSs9bKgTaPWAVs51lmROQHHP1n2h4hvoF0mKP17qI9ZyY3a6pa2' WHERE user_front_id = 6904;
ENDSQL
```

Single-quoted heredoc (`<< 'ENDSQL'`) passes the content literally — no variable expansion.

---

## FIX-003 — CLAUDE.md Reference Docs Gap

**Date:** 2026-06-01  
**Affected:** `f:\Ecommerce_srimart\CLAUDE.md`  
**Symptom:** Four reference docs existed in `markdown/` but were not listed in CLAUDE.md's reference table

### Fix Applied

Added the following four entries to the Reference Docs table in `CLAUDE.md`:

| File | Contents |
|---|---|
| `markdown/url_db_change_guide.md` | Checklist for pointing frontend at a new URL or DB; hardcoded-URL locations; clean deploy steps |
| `markdown/fix_image_issue.md` | Fix for HTTPS mixed-content image blocking (HTTP images on HTTPS site) |
| `markdown/session_delivery_agent_fixes.md` | Delivery agent bug fixes session notes |
| `markdown/session_admin_sync.md` | Admin sync session notes |

Also added a "Deploy to new URL/server" row to the Quick Reference table pointing to `markdown/url_db_change_guide.md`.

---

## Key Gotchas Discovered (add to memory for future sessions)

- **WAR classloader wins over extracted files**: If `ROOT.war` exists alongside the extracted `ROOT/` directory, Tomcat reads from the WAR. Edit the WAR or use JVM `-D` system properties to override.
- **HS512 key size**: JJWT's `signWith(HS512, base64string)` decodes the string first — the decoded bytes must be ≥ 64 bytes. Minimum safe base64 string length: **88 characters** (= 64 bytes decoded).
- **BCrypt + shell**: Never pass a BCrypt hash in a double-quoted shell string. Always use a heredoc with `<< 'ENDSQL'` (single-quoted delimiter).
- **Tomcat port on this server**: Tomcat listens on **port 9999** (not 8080). Nginx proxies `princedemo.dukaansarthi.com` → `127.0.0.1:9999`.

---

## FIX-004 — ContactVo Integer fields saved as NULL instead of 0

**Date:** 2026-06-01  
**Affected:** `/contact/create` — all customers created via DukanSarthi admin  
**Symptom:** Fields `accept_marketing`, `associated_merchant`, `is_feedback_given`, `customer_category_id`, `is_default`, `is_branch`, `is_verified`, `is_mob_no_verify` stored as `NULL` instead of `0`

### Root Cause

`columnDefinition = "int default 0"` in JPA `@Column` **only affects DDL (table creation SQL)**. It does not set a Java-level default. At runtime, Hibernate builds a full `INSERT` statement that explicitly includes every mapped column — including `NULL` for uninitialised `Integer` fields. An explicit `NULL` in the INSERT bypasses the database default, so the DB default of `0` is never used.

### Fix Applied

Added Java field initialisers in [ContactVo.java](F:\dukansarthi\src\main\java\com\croods\vyaparerp\vo\contact\ContactVo.java):

| Field | Type | Before | After |
|---|---|---|---|
| `acceptMarketing` | `Integer` | `null` | `= 0` |
| `associatedmerchant` | `Integer` | `null` | `= 0` |
| `customerCategoryId` | `Long` | `null` | `= 0L` |
| `isFeedbackGiven` | `Integer` | `null` | `= 0` |
| `isdefault` | `Integer` | `null` | `= 0` |
| `isBranch` | `Integer` | `null` | `= 0` |
| `isMobNoVerify` | `Integer` | `null` | `= 0` |
| `isVerified` | `Integer` | `null` | `= 0` |

### Key Rule

> `columnDefinition = "int default 0"` ≠ Java default. Always pair it with `= 0` on the field if you want `0` inserted at runtime.
