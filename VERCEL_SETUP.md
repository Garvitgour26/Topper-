# Topper — Vercel + Google Cloud Setup Guide (Owner Only)

Students never need to enter API keys, Firebase JSON, or manual backups.
As the app owner, configure these **2 Environment Variables** once in your **Vercel Project → Settings → Environment Variables**, then redeploy:

1. **`GEMINI_API_KEY`**
   - Your Google AI Studio / Google Cloud Gemini API key (`AIza...`).
   - Powers **AI Master Lesson**, **Google NotebookLM Study Studio**, **Automatic RBSE Syllabus Detection**, **Study Plan PDF/Image OCR**, and **AI Study Tutor** securely on the server (`/api/ai` & `/api/syllabus`).

2. **`FIREBASE_WEB_CONFIG`**
   - Paste your Firebase Web App config as a single-line JSON string:
     ```json
     {"apiKey":"...","authDomain":"...","projectId":"...","storageBucket":"...","messagingSenderId":"...","appId":"..."}
     ```
   - Enable **Google Sign-In**, **Email/Password**, and **Phone** in **Firebase Authentication**, and create a **Cloud Firestore** database with user-scoped security rules (`users/{uid}`).
   - Once set, every student's profile, syllabus, plans, revisions, Master Lessons, and NotebookLM notebooks sync automatically across mobile and desktop.
