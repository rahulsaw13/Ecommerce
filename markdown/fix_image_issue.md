# Fix: Product Images Not Loading on ecommercetest.dukaansarthi.com

## Root Cause

Images are stored in `product_image.signed_src` as `http://31.97.207.15/uploads/...` (HTTP).  
The site runs on `https://ecommercetest.dukaansarthi.com` (HTTPS).  
Browsers block HTTP resources on HTTPS pages — **mixed content**.

Verify in browser DevTools (F12 → Console):
```
Mixed Content: The page at 'https://...' was loaded over HTTPS,
but requested an insecure image 'http://31.97.207.15/uploads/...'
```

---

## Fix (4 steps — all on the server)

### Step 1 — Find the HTTPS Nginx vhost config

```bash
ssh -i ~/.ssh/server_31_97_207_15 root@31.97.207.15
grep -rn "ecommercetest\|uploads" /etc/nginx/sites-available/ /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null
```

The file is likely `/etc/nginx/sites-available/ecommercetest.dukaansarthi.com`.

### Step 2 — Add `/uploads/` to the HTTPS vhost

Inside the `server { listen 443 ssl ... }` block, add:

```nginx
location /uploads/ {
    alias /var/www/uploads/;
}
```

> If uploads are at `/opt/dukansarthi/uploads/` instead, use that path.  
> Verify with: `ls /var/www/uploads/ | head -5`

Then test and reload:
```bash
sudo nginx -t && sudo systemctl reload nginx
```

### Step 3 — Update existing image URLs in the database

```bash
sudo -u postgres psql -d dukaansarthi_app_clone -c "
UPDATE product_image
SET signed_src = REPLACE(signed_src, 'http://31.97.207.15/uploads/', 'https://ecommercetest.dukaansarthi.com/uploads/')
WHERE signed_src LIKE 'http://31.97.207.15/uploads/%';
"
```

Check how many rows will be updated first (dry run):
```bash
sudo -u postgres psql -d dukaansarthi_app_clone -c "
SELECT COUNT(*) FROM product_image WHERE signed_src LIKE 'http://31.97.207.15/uploads/%';
"
```

### Step 4 — Update backend config so new uploads also use HTTPS

Find the active config file:
```bash
grep -rn "hostinger.upload.base-url" /etc/default/tomcat10 /var/lib/tomcat10/webapps_princedemo/ROOT/WEB-INF/classes/ 2>/dev/null
```

Change the value to:
```
hostinger.upload.base-url=https://ecommercetest.dukaansarthi.com/uploads/
```

Then restart Tomcat:
```bash
sudo systemctl restart tomcat10
```

---

## After the Fix

Images should load immediately after Step 3 (DB update) + Step 2 (Nginx reload) — no rebuild needed.  
Step 4 ensures future image uploads also get the HTTPS URL.

---

## Key Facts

| Thing | Value |
|-------|-------|
| Server IP | 31.97.207.15 |
| DB name | dukaansarthi_app_clone |
| Uploads root on server | `/var/www/uploads/` |
| Bad URL prefix | `http://31.97.207.15/uploads/` |
| Correct URL prefix | `https://ecommercetest.dukaansarthi.com/uploads/` |
| Backend config file (prod) | `/var/lib/tomcat10/webapps_princedemo/ROOT/WEB-INF/classes/application-prod.properties` |
