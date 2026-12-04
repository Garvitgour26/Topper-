const KEYWORDS = /(class.?11|class.?12|xi|xii|senior secondary|syllabus|model paper|question|exam|board|practical|2026|2027|ncert|rational|deleted|curriculum|blue.?print|marking|book|textbook)/i;

async function fetchPortalLinks(url, sourceName) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 Topper-RBSE-Study-App/1.0' },
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { source: sourceName, url, ok: false, error: `HTTP ${resp.status}`, items: [] };
    }
    const html = await resp.text();
    const items = [];
    const seen = new Set();
    const regex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
      const href = match[1].trim();
      const text = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.length < 10 || text.length > 220) continue;
      if (/^(javascript:|#|mailto:)/i.test(href)) continue;
      if (!KEYWORDS.test(text)) continue;

      let fullUrl = href;
      if (!/^https?:\/\//i.test(href)) {
        try {
          fullUrl = new URL(href, url).href;
        } catch {
          continue;
        }
      }
      const key = `${text}|${fullUrl}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ title: text, url: fullUrl, source: sourceName });
      if (items.length >= 15) break;
    }
    return { source: sourceName, url, ok: true, checkedAt: new Date().toISOString(), items };
  } catch (err) {
    return { source: sourceName, url, ok: false, error: err.message, items: [] };
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const [rbse, ncert, ncertBooks] = await Promise.all([
    fetchPortalLinks('https://rajeduboard.rajasthan.gov.in/', 'RBSE Official Portal'),
    fetchPortalLinks('https://ncert.nic.in/syllabus.php', 'NCERT Official Portal'),
    fetchPortalLinks('https://ncert.nic.in/textbook.php', 'NCERT Textbooks Portal'),
  ]);

  res.status(200).json({
    checkedAt: new Date().toISOString(),
    sources: [rbse, ncert, ncertBooks],
  });
}
