# New Server Setup — DukanSarthi + Ecommerce Frontend
# Oracle Cloud Ubuntu 22.04 (E2.1.Micro or better)

---

## 1. SSH into Server

```bash
ssh -i "/path/to/your-key.key" ubuntu@<SERVER_IP>
```

---

## 2. Install Java 21

```bash
sudo apt update
sudo apt install -y openjdk-21-jdk
java -version
# Should show: openjdk version "21..."
```

---

## 3. Install PostgreSQL

```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable postgresql
sudo systemctl start postgresql

# Set postgres password
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'root';"

# Create database
sudo -u postgres createdb dukaansarthi_latest
```

---

## 4. Restore Database

Copy your database dump to the server first:
```bash
# From your Windows machine (Git Bash):
scp -i "/path/to/key.key" backup.sql ubuntu@<SERVER_IP>:/tmp/backup.sql
```

Then restore:
```bash
sudo -u postgres psql -d dukaansarthi_latest < /tmp/backup.sql
```

---

## 5. Tune PostgreSQL

```bash
sudo nano /etc/postgresql/14/main/postgresql.conf
```

Change this line:
```
shared_buffers = 64MB        # default is 128MB — keep low on small servers
```

```bash
sudo systemctl restart postgresql
```

---

## 6. Install Tomcat 10.1.55

```bash
cd /opt
sudo wget https://archive.apache.org/dist/tomcat/tomcat-10/v10.1.55/bin/apache-tomcat-10.1.55.tar.gz
sudo tar -xzf apache-tomcat-10.1.55.tar.gz
sudo mv apache-tomcat-10.1.55 tomcat
sudo rm apache-tomcat-10.1.55.tar.gz

# Make scripts executable
sudo chmod +x /opt/tomcat/bin/*.sh
```

---

## 7. Create Tomcat Directories

```bash
sudo mkdir -p /opt/dukansarthi/logs
sudo mkdir -p /opt/dukansarthi/report
sudo mkdir -p /opt/dukansarthi/uploads
```

---

## 8. Configure JVM Options

```bash
sudo nano /opt/tomcat/bin/setenv.sh
```

Paste this entire content:
```bash
#!/bin/bash
export JAVA_OPTS="-Xms128m -Xmx560m \
-XX:+UseG1GC \
-XX:MaxGCPauseMillis=200 \
-XX:InitiatingHeapOccupancyPercent=35 \
-XX:G1ReservePercent=20 \
-XX:MaxMetaspaceSize=192m \
-Dspring.profiles.active=prod,proxy \
-Dspring.datasource.url=jdbc:postgresql://localhost:5432/dukaansarthi_latest \
-Dspring.datasource.username=postgres \
-Dspring.datasource.password=root \
-DJASPER_REPORT_PATH=/opt/dukansarthi/report \
-Dlogging.file.name=/opt/dukansarthi/logs/app.log \
-DVASY_ALLOW_ORIGINS=http://<SERVER_IP>,http://localhost \
-Dhostinger.upload.root-directory=/opt/dukansarthi/uploads \
-Dhostinger.upload.base-url=http://<SERVER_IP>/uploads/ \
-DFILE_UPLOAD_SERVER=HOSTINGER \
-Dspring.main.lazy-initialization=true \
-Disschedule=false \
-Dserver.tomcat.threads.max=50 \
-Dserver.tomcat.threads.min-spare=5 \
-Dspring.kafka.bootstrap-servers=localhost:9092 \
-Dspring.kafka.producer.properties.request.timeout.ms=3000 \
-Dspring.kafka.producer.properties.max.block.ms=3000 \
-Dspring.kafka.consumer.properties.request.timeout.ms=3000 \
-Dspring.autoconfigure.exclude=\
org.springframework.boot.autoconfigure.kafka.KafkaAutoConfiguration,\
org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration,\
org.springframework.boot.autoconfigure.data.redis.RedisRepositoriesAutoConfiguration"
```

> Replace `<SERVER_IP>` with your actual server IP.

```bash
sudo chmod +x /opt/tomcat/bin/setenv.sh
```

---

## 9. Create systemd Service

```bash
sudo nano /etc/systemd/system/tomcat.service
```

Paste:
```ini
[Unit]
Description=Apache Tomcat 10
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=root
Group=root
Environment="JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64"
Environment="CATALINA_HOME=/opt/tomcat"
ExecStart=/opt/tomcat/bin/catalina.sh run
ExecStop=/opt/tomcat/bin/shutdown.sh
Restart=on-failure
RestartSec=30
TimeoutStartSec=900
TimeoutStopSec=60
KillMode=control-group

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable tomcat
```

---

## 10. Deploy the WAR

Build on your Windows machine first:
```powershell
cd F:\dukansarthi
.\mvnw.cmd package -DskipTests
# Output: target\vyaparerp-2.0.1.war
```

Copy to server:
```bash
# From Windows Git Bash:
scp -i "/path/to/key.key" F:/dukansarthi/target/vyaparerp-2.0.1.war ubuntu@<SERVER_IP>:/tmp/
```

Deploy:
```bash
# Remove default ROOT app
sudo rm -rf /opt/tomcat/webapps/ROOT
sudo rm -f /opt/tomcat/webapps/ROOT.war

# Copy WAR — Tomcat extracts it automatically on start
sudo cp /tmp/vyaparerp-2.0.1.war /opt/tomcat/webapps/ROOT.war
```

---

## 11. Enable zswap (Better Swap Performance)

```bash
# Enable now
echo 1 | sudo tee /sys/module/zswap/parameters/enabled
echo lz4 | sudo tee /sys/module/zswap/parameters/compressor
echo 20 | sudo tee /sys/module/zswap/parameters/max_pool_percent

# Make permanent on reboot
sudo nano /etc/rc.local
```

Paste:
```bash
#!/bin/bash
echo 1 > /sys/module/zswap/parameters/enabled
echo lz4 > /sys/module/zswap/parameters/compressor
echo 20 > /sys/module/zswap/parameters/max_pool_percent
exit 0
```

```bash
sudo chmod +x /etc/rc.local
```

---

## 12. Add Swap Space (if not already present)

```bash
# Check existing swap
swapon --show

# If no swap, create 4GB swap file
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile

# Make permanent
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 13. Install and Configure Nginx

```bash
sudo apt install -y nginx
sudo systemctl enable nginx
```

```bash
sudo nano /etc/nginx/sites-available/default
```

Replace entire content with:
```nginx
server {
    listen 80;
    server_name <SERVER_IP>;

    # Backend API
    location /api/ {
        proxy_pass http://localhost:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 120s;
    }

    # File uploads served directly
    location /uploads/ {
        alias /opt/dukansarthi/uploads/;
    }

    # Frontend React app
    location / {
        root /var/www/ecommerce;
        index index.html;
        try_files $uri $uri/ /index.html;
    }
}
```

```bash
sudo nginx -t
sudo systemctl reload nginx
```

---

## 14. Deploy Frontend (React)

Build on Windows:
```powershell
cd F:\Ecommerce_srimart
npm run build:prod
```

Copy to server:
```bash
# From Windows Git Bash:
scp -i "/path/to/key.key" -r F:/Ecommerce_srimart/build/* ubuntu@<SERVER_IP>:/tmp/frontend/
```

On server:
```bash
sudo mkdir -p /var/www/ecommerce
sudo cp -r /tmp/frontend/* /var/www/ecommerce/
sudo systemctl reload nginx
```

---

## 15. Start Tomcat

```bash
sudo systemctl start tomcat
```

**Startup takes 15–20 minutes on a 1-OCPU server. Do not restart during this time.**

Watch progress:
```bash
tail -f /opt/dukansarthi/logs/app.log
```

Wait for this line:
```
Started VyaparerpApplication in XXX seconds
```

---

## 16. Verify Everything is Working

```bash
# Backend API
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/api/v1/ecommerce/user_dashboard/all_active_products

# Should return 200

# Check from browser
http://<SERVER_IP>/api/v1/ecommerce/user_dashboard/all_active_products
http://<SERVER_IP>/   # Frontend
```

---

## Key Notes

| Thing | Value |
|---|---|
| Tomcat port | 8080 |
| Nginx port | 80 |
| DB name | dukaansarthi_latest |
| DB user | postgres |
| DB password | root |
| App log | /opt/dukansarthi/logs/app.log |
| WAR location | /opt/tomcat/webapps/ROOT.war |
| Uploads | /opt/dukansarthi/uploads/ |
| JVM heap | 560MB (-Xmx560m) |

## Useful Commands

```bash
# Check Tomcat status
sudo systemctl status tomcat

# Check if Java is running
ps aux | grep java | grep -v grep

# Check memory
free -h

# Tomcat logs
tail -f /opt/dukansarthi/logs/app.log
tail -f /opt/tomcat/logs/catalina.out

# Restart only if process is dead
ps aux | grep java | grep -v grep
# If no output → sudo systemctl start tomcat
# If process exists → DO NOT restart, it is still starting
```
