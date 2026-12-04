import officialCheck from './official-check.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET') {
    return officialCheck(req, res);
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const clean = (v, fb = '') => String(v ?? fb).trim().slice(0, 80);
  const subjectName = clean(req.body?.subjectName, 'Subject');
  const className = clean(req.body?.className, '12th');
  const medium = clean(req.body?.medium, 'English');
  const stream = clean(req.body?.stream, 'Arts');
  const session = clean(req.body?.session, '2026–2027');
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    res.status(200).json({
      officialSubjectName: subjectName,
      verificationStatus: 'Verification Pending',
      officialSourceUrl: 'https://rajeduboard.rajasthan.gov.in/',
      ncertReferenceUrl: 'https://ncert.nic.in/syllabus.php',
      session,
      examPattern: '',
      practicalSyllabus: '',
      deletedChapters: [],
      books: [],
      note: 'Server AI search not configured yet; marked Verification Pending without generating fake chapters.',
    });
    return;
  }

  try {
    const prompt = `Search official Rajasthan Board (rajeduboard.rajasthan.gov.in) and NCERT (ncert.nic.in) websites for the official ${session} syllabus of:
- Board: RBSE (Board of Secondary Education, Rajasthan)
- Class: ${className}
- Stream: ${stream}
- Medium: ${medium}
- Subject: ${subjectName}

STRICT RULES:
1. Prioritize official RBSE syllabus documents on rajeduboard.rajasthan.gov.in.
2. Use NCERT official textbooks (ncert.nic.in) as supporting reference.
3. ONLY include books, chapters, topics, deleted chapters, and exam pattern details verified from search results.
4. If the official chapter list cannot be verified from search results, set "verificationStatus" to "Verification Pending" and return "books": []. NEVER invent fake chapters.

Return strictly valid JSON:
{
  "officialSubjectName": "string",
  "verificationStatus": "Verified" | "Partial (NCERT Reference)" | "Verification Pending",
  "officialSourceUrl": "string",
  "ncertReferenceUrl": "string",
  "session": "${session}",
  "examPattern": "string",
  "practicalSyllabus": "string",
  "deletedChapters": ["string"],
  "books": [
    {
      "bookName": "string",
      "chapters": [
        { "chapterNumber": "string", "chapterName": "string", "totalTopics": number, "importantTopics": "string" }
      ]
    }
  ]
}`;

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.1 },
        }),
      }
    );

    const data = await upstream.json().catch(() => ({}));
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('\n').trim();
    const urls = (data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
      .map((c) => c.web?.uri)
      .filter(Boolean);

    let parsed = null;
    try {
      const fenced = text.match(/```json\s*([\s\S]*?)```/i) || text.match(/```\s*([\s\S]*?)```/i);
      const raw = fenced ? fenced[1] : text;
      const start = raw.indexOf('{');
      parsed = JSON.parse(raw.slice(start, raw.lastIndexOf('}') + 1));
    } catch {
      parsed = {
        officialSubjectName: subjectName,
        verificationStatus: 'Verification Pending',
        officialSourceUrl: urls[0] || 'https://rajeduboard.rajasthan.gov.in/',
        ncertReferenceUrl: urls.find((u) => u.includes('ncert.nic.in')) || 'https://ncert.nic.in/',
        session,
        examPattern: '',
        practicalSyllabus: '',
        deletedChapters: [],
        books: [],
      };
    }

    res.status(200).json({
      officialSubjectName: parsed.officialSubjectName || subjectName,
      verificationStatus: parsed.verificationStatus || 'Verification Pending',
      officialSourceUrl: parsed.officialSourceUrl || urls[0] || 'https://rajeduboard.rajasthan.gov.in/',
      ncertReferenceUrl: parsed.ncertReferenceUrl || 'https://ncert.nic.in/',
      session: parsed.session || session,
      examPattern: parsed.examPattern || '',
      practicalSyllabus: parsed.practicalSyllabus || '',
      deletedChapters: Array.isArray(parsed.deletedChapters) ? parsed.deletedChapters : [],
      books: Array.isArray(parsed.books) ? parsed.books : [],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
