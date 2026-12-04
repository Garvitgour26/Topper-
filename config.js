export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  let firebaseConfig = null;
  if (process.env.FIREBASE_WEB_CONFIG) {
    try {
      firebaseConfig = JSON.parse(process.env.FIREBASE_WEB_CONFIG);
    } catch {
      firebaseConfig = null;
    }
  }

  res.status(200).json({
    ok: true,
    firebaseConfig,
    firebaseVapidKey: process.env.FIREBASE_VAPID_KEY || '',
    hasServerAI: Boolean(process.env.GEMINI_API_KEY),
    hasCloudDatabase: Boolean(firebaseConfig?.apiKey && firebaseConfig?.projectId),
    hasPushServer: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT && process.env.FIREBASE_VAPID_KEY),
  });
}
