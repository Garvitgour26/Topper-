const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const ALLOWED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash']);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      configured: false,
      error: 'Cloud AI service unavailable; using built-in study engine.',
    });
    return;
  }

  try {
    const { model = 'gemini-2.5-flash', body } = req.body || {};
    const safeModel = ALLOWED_MODELS.has(model) ? model : 'gemini-2.5-flash';

    if (!body || !Array.isArray(body.contents) || body.contents.length > 20) {
      res.status(400).json({ error: 'Invalid AI request payload' });
      return;
    }

    const url = `${GEMINI_BASE}/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: data?.error?.message || `Upstream HTTP ${upstream.status}` });
      return;
    }

    res.status(200).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Server AI request failed' });
  }
}
