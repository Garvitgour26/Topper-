import crypto from 'node:crypto';

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = base64url(signer.sign(serviceAccount.private_key));
  const jwt = `${header}.${claim}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData?.error_description || 'Failed to get Google OAuth token');
  }
  return tokenData.access_token;
}

async function verifyFirebaseIdToken(idToken, webApiKey) {
  if (!idToken || !webApiKey) return null;
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => ({}));
  return data?.users?.[0]?.localId || null;
}

async function fetchUserDeviceTokens(projectId, uid, accessToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}/devices`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) return [];
  const data = await resp.json().catch(() => ({}));
  const docs = Array.isArray(data.documents) ? data.documents : [];
  const results = [];
  for (const d of docs) {
    const f = d.fields || {};
    const token = f.fcmToken?.stringValue || '';
    const deviceId = f.deviceId?.stringValue || '';
    const active = f.active?.booleanValue !== false;
    if (token && active) {
      results.push({ deviceId, token, docName: d.name });
    }
  }
  return results;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let serviceAccount = null;
  let webConfig = null;
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    }
    if (process.env.FIREBASE_WEB_CONFIG) {
      webConfig = JSON.parse(process.env.FIREBASE_WEB_CONFIG);
    }
  } catch {
    serviceAccount = null;
  }

  if (!serviceAccount?.client_email || !serviceAccount?.private_key || !serviceAccount?.project_id) {
    res.status(200).json({
      ok: true,
      mode: 'local-sw',
      sent: 0,
      note: 'FCM server push activates once FIREBASE_SERVICE_ACCOUNT is configured.',
    });
    return;
  }

  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUid = await verifyFirebaseIdToken(idToken, webConfig?.apiKey);
    if (!verifiedUid) {
      res.status(401).json({ error: 'Unauthorized push request' });
      return;
    }

    const {
      title = 'Login Successful',
      body = '',
      isNewDevice = false,
      deviceLabel = 'Browser Device',
      loginTime = new Date().toLocaleString('en-IN'),
      currentDeviceId = '',
    } = req.body || {};

    // Never include password, OTP, phone number, or email in push payload
    const safeTitle = isNewDevice
      ? 'Security Alert: New Device Login'
      : String(title).slice(0, 80);
    const safeBody = body
      ? String(body).slice(0, 180)
      : `Login Successful · Device: ${String(deviceLabel).slice(0, 60)} · Time: ${String(loginTime).slice(0, 50)}`;

    const accessToken = await getGoogleAccessToken(serviceAccount);
    const devices = await fetchUserDeviceTokens(serviceAccount.project_id, verifiedUid, accessToken);

    let sent = 0;
    let failed = 0;
    const staleDocs = [];

    for (const dev of devices) {
      // On new-device login, notify existing devices; also notify current if desired
      if (!dev.token) continue;
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: dev.token,
              notification: {
                title: safeTitle,
                body: safeBody,
              },
              data: {
                type: isNewDevice ? 'new_device_login' : 'login_success',
                deviceLabel: String(deviceLabel).slice(0, 60),
                loginTime: String(loginTime).slice(0, 50),
                deviceId: String(currentDeviceId).slice(0, 60),
              },
              webpush: {
                headers: { Urgency: 'high' },
                notification: {
                  title: safeTitle,
                  body: safeBody,
                  icon: '/icons/icon-192.png',
                  badge: '/icons/icon-192.png',
                  tag: isNewDevice ? 'topper-security-alert' : 'topper-login-alert',
                },
                fcm_options: { link: '/#dashboard' },
              },
            },
          }),
        }
      );

      if (fcmRes.ok) {
        sent++;
      } else {
        failed++;
        const errJson = await fcmRes.json().catch(() => ({}));
        const code = errJson?.error?.details?.[0]?.errorCode || '';
        if (code === 'UNREGISTERED' && dev.docName) {
          staleDocs.push(dev.docName);
        }
      }
    }

    // Clean up unregistered stale tokens
    for (const docName of staleDocs) {
      await fetch(`https://firestore.googleapis.com/v1/${docName}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }

    res.status(200).json({ ok: true, mode: 'fcm', sent, failed });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Push dispatch failed' });
  }
}
