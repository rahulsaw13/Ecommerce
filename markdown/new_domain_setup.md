# Adding a New Domain to the Server

Server IP: `72.61.242.55` | IPv6: `2a02:4780:12:6005::1`

---

## Step 1 — Hostinger DNS

Log in to Hostinger → **Domains** → select your domain → **DNS / Nameservers** → **Manage DNS Records**

Add these records:

| Type | Name | Points to | TTL |
|------|------|-----------|-----|
| A | `@` | `72.61.242.55` | 300 |
| A | `www` | `72.61.242.55` | 300 |
| AAAA | `@` | `2a02:4780:12:6005::1` | 300 |
| AAAA | `www` | `2a02:4780:12:6005::1` | 300 |

For a **subdomain** (e.g. `shop.yourdomain.com`), use `shop` as the Name instead of `@`.

Wait 5–30 minutes for DNS to propagate. Verify with:
```bash
nslookup yourdomain.com
# Should return 72.61.242.55
```

---

## Step 2 — Nginx Config

SSH into the server:
```bash
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55
```

### Option A — Ecommerce Storefront (React frontend + API)

Use this for a customer-facing shop (like `srirammart-dev.dukaansarthi.com`).

```bash
nano /etc/nginx/sites-available/yourdomain.com
```

Paste:
```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    client_max_body_size 50M;

    # Backend API
    location /api/ {
        proxy_pass http://localhost:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 120s;
        proxy_connect_timeout 60s;
    }

    # Uploaded files
    location /uploads/ {
        root /opt/dukansarthi;
        try_files $uri @old_server_uploads;
    }
    location @old_server_uploads {
        proxy_pass http://31.97.207.15;
        proxy_set_header Host 31.97.207.15;
    }

    # React app
    location / {
        root /var/www/ecommerce;
        index index.html;
        try_files $uri $uri/ /index.html;
    }
}
```

### Option B — ERP Backend Only

Use this for admin/ERP access (like `erp-dev.dukaansarthi.com`).

```bash
nano /etc/nginx/sites-available/yourdomain.com
```

Paste:
```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    client_max_body_size 50M;

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|woff|woff2|ttf|svg)$ {
        proxy_pass http://localhost:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }

    location / {
        proxy_pass http://localhost:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 300s;
        proxy_connect_timeout 60s;
    }
}
```

### Enable the config

```bash
ln -s /etc/nginx/sites-available/yourdomain.com /etc/nginx/sites-enabled/
nginx -t          # must say "test is successful"
systemctl reload nginx
```

---

## Step 3 — SSL Certificate (Let's Encrypt)

```bash
certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

- Certbot will automatically edit the Nginx config to add HTTPS and redirect HTTP → HTTPS.
- Certificate auto-renews every 90 days via a cron job already installed by certbot.

Verify renewal works:
```bash
certbot renew --dry-run
```

---

## Step 4 — Backend Tenant Mapping (Ecommerce only)

The Spring Boot backend resolves the domain to a company via `X-Tenant-Domain` header.  
You must add a row to the `ecommerce_tenants` table so the new domain maps to the correct company:

```sql
-- Connect to DB on server:
-- sudo -u postgres psql -d dukaansarthi_app_clone

INSERT INTO ecommerce_tenants (domain, company_id)
VALUES ('yourdomain.com', 6889);
-- Replace 6889 with the correct company_id
```

Without this row the API will return errors for the new domain.

---

## Quick Checklist

- [ ] DNS A record added → `72.61.242.55`
- [ ] DNS AAAA record added → `2a02:4780:12:6005::1`
- [ ] DNS propagated (`nslookup yourdomain.com` returns correct IP)
- [ ] Nginx config created in `/etc/nginx/sites-available/`
- [ ] Symlink created in `/etc/nginx/sites-enabled/`
- [ ] `nginx -t` passes
- [ ] `nginx reload` done
- [ ] `certbot --nginx` run successfully
- [ ] Tenant row added to `ecommerce_tenants` (ecommerce only)
- [ ] Test: open `https://yourdomain.com` in browser — green padlock ✅

---

## Existing Domains on This Server

| Domain | Type | Purpose |
|--------|------|---------|
| `srirammart-dev.dukaansarthi.com` | Ecommerce | SriramMart customer storefront |
| `erp-dev.dukaansarthi.com` | ERP | DukanSarthi admin/ERP panel |
