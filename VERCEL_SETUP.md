# Topper — Vercel + Google Cloud & FCM Push Setup Guide (Owner Only)

Students never need to enter API keys, Firebase JSON, or manual backups.
As the app owner, configure these **Environment Variables** once in your **Vercel Project → Settings → Environment Variables**, then redeploy:

1. **`GEMINI_API_KEY`**
   - Your Google AI Studio / Google Cloud Gemini API key (`AIza...`).
   - Powers **AI Study Assistant & Smart Search (Streaming)**, **Exam Preparation Mode**, **AI Master Lesson**, **Google NotebookLM Study Studio**, **Automatic Syllabus Detection**, and **Study Plan PDF/Image OCR** securely on the server (`/api/ai` & `/api/syllabus`). Never exposed to the frontend.

2. **`FIREBASE_WEB_CONFIG`**
   - Paste your Firebase Web App config as a single-line JSON string:
     ```json
     {"apiKey":"...","authDomain":"...","projectId":"...","storageBucket":"...","messagingSenderId":"...","appId":"..."}
     ```
   - Enable **Google Sign-In**, **Email/Password**, and **Phone** in **Firebase Authentication**, and create a **Cloud Firestore** database with user-scoped security rules (`users/{uid}`).

3. **`FIREBASE_VAPID_KEY`** *(For Background Web Push / Login Notifications across devices)*
   - In Firebase Console → **Project Settings → Cloud Messaging → Web Push certificates**, click **Generate key pair** and paste the public key here.

4. **`FIREBASE_SERVICE_ACCOUNT`** *(For Server-Side FCM Push Delivery via `/api/notify`)*
   - In Firebase Console → **Project Settings → Service accounts → Generate new private key**, paste the downloaded JSON as a single-line string here.
   - Enables background Web Push notifications (even when the app/browser is closed) for **Login Successful** and **Security Alert: New Device Login** across all registered devices.
