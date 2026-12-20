====================================================
  GOOGLE SIGN-IN SETUP GUIDE — Srimart Ecommerce
====================================================

The frontend and backend code is already written.
You only need to configure a real Google Client ID.

----------------------------------------------------
STEP 1 — Create Google OAuth Client ID
----------------------------------------------------

1. Open: https://console.cloud.google.com
2. Create a new project (or select an existing one)
3. Go to: APIs & Services → Credentials
4. Click: Create Credentials → OAuth 2.0 Client ID
5. Application type: Web application
6. Name: Srimart Ecommerce (or anything you like)

7. Under "Authorized JavaScript origins", add:
      http://localhost:3000

8. Under "Authorized redirect URIs", add:
      http://localhost:3000

9. Click Create
10. Copy the Client ID shown — it looks like:
      123456789-xxxxxxxxxxxxxxxx.apps.googleusercontent.com

----------------------------------------------------
STEP 2 — Add Client ID to Frontend (.env.local)
----------------------------------------------------

File: f:\Ecommerce_srimart\.env.local

Add this line (replace with your actual Client ID):

   REACT_APP_GOOGLE_CLIENT_ID=123456789-xxxxxxxxxxxxxxxx.apps.googleusercontent.com

Full file should look like:

   HTTPS=false
   REACT_APP_BASE_URL=http://localhost:8070
   REACT_APP_GOOGLE_CLIENT_ID=123456789-xxxxxxxxxxxxxxxx.apps.googleusercontent.com

----------------------------------------------------
STEP 3 — Add Client ID to Backend (application-local.properties)
----------------------------------------------------

File: F:\dukansarthi\src\main\resources\application-local.properties

Find this line:
   ecommerce.google.client-id=abcd

Replace with your actual Client ID:
   ecommerce.google.client-id=123456789-xxxxxxxxxxxxxxxx.apps.googleusercontent.com

----------------------------------------------------
STEP 4 — Check Database Column Exists
----------------------------------------------------

Run this SQL query in your PostgreSQL database:

   SELECT column_name FROM information_schema.columns
   WHERE table_name = 'ecommerce_users' AND column_name = 'google_id';

If the column is MISSING, run this to add it:

   ALTER TABLE ecommerce_users ADD COLUMN google_id VARCHAR(255);

----------------------------------------------------
STEP 5 — Restart Everything
----------------------------------------------------

1. Restart DukanSarthi backend (Spring Boot)
2. Restart the React frontend:
      npm start

----------------------------------------------------
HOW IT WORKS (for reference)
----------------------------------------------------

1. User clicks "Sign in with Google" on the login page
2. Google One Tap popup appears
3. User selects their Google account
4. Google sends a JWT (credential token) to the frontend
5. Frontend sends that token to:
      POST http://localhost:8070/api/v1/ecommerce/users/google_signin
      Body: { "token": "<google-jwt>" }
6. Backend verifies the JWT using your Client ID
7. Backend finds or creates the user by Google ID / email
8. User is logged in and redirected to home page

----------------------------------------------------
NOTE
----------------------------------------------------

- The same Client ID must be used in BOTH frontend and backend.
- If you deploy to production, add your production domain
  (e.g. https://yourdomain.com) to the Authorized JavaScript
  origins in Google Cloud Console.
- The OAuth Consent Screen must be configured in Google Cloud
  Console (APIs & Services → OAuth consent screen) before
  external users can log in.

====================================================
