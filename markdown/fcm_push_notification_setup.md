# FCM Push Notification Setup — SriramMart Customer App

## Overview

Sends push notifications to customer Flutter app (`F:\EcommerceApp`) via Firebase Cloud Messaging (FCM).
Backend uses FCM V1 API (service account JSON). Trigger: order set to "Out for Delivery".

---

## Firebase Project

- **Project:** `dukaansarthi-app`
- **Project Number:** `154726996818`
- **Console:** https://console.firebase.google.com/project/dukaansarthi-app
- **Package name registered:** `com.app.sriram_mart`
- **FCM API:** V1 (enabled) — Legacy API is disabled, do NOT enable it

---

## Files Changed

### Flutter App (`F:\EcommerceApp`)

| File | Change |
|------|--------|
| `android/app/google-services.json` | Added — download from Firebase Console → Project Settings → Android app |
| `android/settings.gradle.kts` | Added `com.google.gms.google-services` plugin v4.4.2 |
| `android/app/build.gradle.kts` | Added `id("com.google.gms.google-services")` to plugins block |
| `pubspec.yaml` | Added `firebase_core: ^3.8.0` and `firebase_messaging: ^15.1.4` |
| `lib/main.dart` | Firebase init, background handler, local notification on FCM receive |
| `lib/Services/Providers/auth.provider.dart` | FCM token registered to backend after login (OTP + email) |

### Backend (`F:\dukansarthi`)

| File | Change |
|------|--------|
| `EcommerceAppController.java` | Added `POST /api/v1/ecommerce/fcm/register` endpoint to save customer FCM tokens |
| `EcommerceAppController.java` | FCM push to customer when order → "Out for Delivery" (two trigger points) |
| `EcommerceAppController.java` | FCM push to delivery agent when order assigned to them |

---

## How It Works

```
Customer logs in (OTP or email)
  → Flutter calls FirebaseMessaging.instance.getToken()
  → POST /api/v1/ecommerce/fcm/register { user_id, token }
  → Saved in fcm_token table (userRoleId = 0 = ecommerce customer)

Admin sets order "Out for Delivery"
  → Backend: fcmTokenService.getFcmTokenByUserFrontId(customerId)
  → firebaseSevice.sendNotification(data, token)
  → Firebase servers push to customer's phone

Admin assigns delivery agent
  → Backend: fcmTokenService.getFcmTokenByUserFrontId(agentId)  [agentId = user_front_id]
  → firebaseSevice.sendNotification(data, token)
  → Firebase servers push to delivery agent's app
```

---

## DB Table: `fcm_token`

```sql
-- customer tokens: user_role_id = 0, user_front_id = ecommerce_users.id
-- delivery agent tokens: user_role_id = (agent's ERP role), user_front_id = user_front.id
SELECT * FROM fcm_token WHERE user_role_id = 0;  -- customer app tokens
```

---

## Backend Service Account

File on server: `/opt/tomcat/webapps/ROOT/WEB-INF/classes/firebase-service-account.json`
Loaded by: `FirebaseMessagingConfig.java` via `GoogleCredentials.fromStream()`

**To regenerate service account key:**
1. Firebase Console → Project Settings → Service accounts
2. Generate new private key → download JSON
3. SCP to server: `scp -i ~/.ssh/server_72_61_242_55 firebase-service-account.json root@72.61.242.55:/opt/tomcat/webapps/ROOT/WEB-INF/classes/firebase-service-account.json`
4. Restart Tomcat

---

## Flutter Setup Steps (if rebuilding from scratch)

1. Create/open Firebase project at console.firebase.google.com
2. Add Android app → package name: `com.app.sriram_mart`
3. Download `google-services.json` → place at `android/app/google-services.json`
4. Add to `android/settings.gradle.kts` plugins block:
   ```kotlin
   id("com.google.gms.google-services") version "4.4.2" apply false
   ```
5. Add to `android/app/build.gradle.kts` plugins block:
   ```kotlin
   id("com.google.gms.google-services")
   ```
6. Add to `pubspec.yaml` dependencies:
   ```yaml
   firebase_core: ^3.8.0
   firebase_messaging: ^15.1.4
   ```
7. Run `flutter pub get`
8. Run `flutter build apk --debug`

---

## Backend Deploy Steps

```powershell
# SCP changed Java file to server
scp -i ~/.ssh/server_72_61_242_55 EcommerceAppController.java root@72.61.242.55:/root/dukansarthi/src/main/java/com/croods/vyaparerp/ecommerce/controller/

# Build on server
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55 "rm -rf /root/dukansarthi/target && cd /root/dukansarthi && export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 && mvn package -DskipTests"

# Deploy WAR (BCEL workaround: extract to ROOT/, never place ROOT.war)
ssh -i ~/.ssh/server_72_61_242_55 root@72.61.242.55 "systemctl stop tomcat && rm -rf /opt/tomcat/webapps/ROOT && mkdir -p /opt/tomcat/webapps/ROOT && cd /opt/tomcat/webapps/ROOT && jar -xf /root/dukansarthi/target/vyaparerp-2.0.1.war && systemctl start tomcat"
```

---

## Notification Channels

| Channel ID | Purpose |
|------------|---------|
| `fcm_channel` | FCM push (order status, delivery) |
| `order_status` | Local notifications from order status watcher |
| `ORDER_ASSIGN_CHANNEL` | FCM to delivery agent on assignment |

---

## Troubleshooting

| Problem | Check |
|---------|-------|
| Notification not received | Verify `fcm_token` row exists for user (userRoleId=0) |
| Token registration fails | Check `/api/v1/ecommerce/fcm/register` returns 200 |
| FCM send fails (backend log) | Token may be expired — backend auto-deletes on `FirebaseMessagingException` |
| `google-services.json` mismatch | Project ID in JSON must be `dukaansarthi-app` |
| Build fails: "google-services plugin" | Verify plugin added to both `settings.gradle.kts` AND `app/build.gradle.kts` |
