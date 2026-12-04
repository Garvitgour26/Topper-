// Client-side file readers & deterministic study plan parser (Excel/CSV via SheetJS, PDF via PDF.js, Images via Base64)

let xlsxMod = null;
let pdfjsLib = null;

async function getXLSX() {
  if (xlsxMod) return xlsxMod;
  xlsxMod = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
  return xlsxMod;
}

async function getPDFJS() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.worker.min.mjs';
  return pdfjsLib;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function extractExcelText(file) {
  const XLSX = await getXLSX();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const lines = [];
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    lines.push(`--- Sheet: ${name} ---`);
    for (const row of rows) {
      const cleaned = row.map((c) => String(c ?? '').trim()).filter(Boolean);
      if (cleaned.length) lines.push(cleaned.join(' | '));
    }
  }
  return lines.join('\n');
}

export async function extractPdfText(file) {
  const pdfjs = await getPDFJS();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 25); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str).join(' ');
    if (text.trim()) pages.push(text.trim());
  }
  return pages.join('\n');
}

export function matchSubject(rawText, subjects) {
  const lower = rawText.toLowerCase();
  // Exact or substring match
  for (const s of subjects) {
    if (lower.includes(s.name.toLowerCase())) return s;
  }
  // Common abbreviations
  const aliases = [
    { keys: ['geo', 'bhugol'], target: 'geography' },
    { keys: ['pol', 'polity', 'civics', 'rajniti'], target: 'political' },
    { keys: ['draw', 'art', 'sketch', 'chitra'], target: 'drawing' },
    { keys: ['eng', 'flamingo', 'vistas'], target: 'english' },
    { keys: ['hin', 'aroh', 'vitan'], target: 'hindi' },
  ];
  for (const alias of aliases) {
    if (alias.keys.some((k) => lower.includes(k))) {
      const found = subjects.find((s) => s.name.toLowerCase().includes(alias.target));
      if (found) return found;
    }
  }
  return null;
}

/**
 * Deterministic local parser for text / CSV / Excel / digital PDF study plans
 * Supports formats like:
 * Day 1:
 * - Geography: Chapter 1
 * - Drawing: Chapter 1
 * Or table rows: Day 1 | Geography | Chapter 1 | ...
 */
export function parseStudyPlanLocally(rawText, subjects) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const targets = [];
  let currentDay = 1;

  for (const line of lines) {
    if (line.startsWith('--- Sheet:')) continue;

    // Detect "Day X" header or prefix
    const dayMatch = line.match(/\bday\s*[-:#]?\s*(\d{1,2})\b/i);
    if (dayMatch) {
      const num = parseInt(dayMatch[1], 10);
      if (num >= 1 && num <= 30) {
        currentDay = num;
      }
      // If line is purely "Day 1:" or "Day 1", move to next line
      const rest = line.replace(/\bday\s*[-:#]?\s*\d{1,2}\b[:\-|\s]*/i, '').trim();
      if (!rest) continue;

      // Otherwise parse remainder (could be "Day 1 | Geography | Chapter 1")
      parseLineTargets(rest, currentDay, subjects, targets);
      continue;
    }

    parseLineTargets(line, currentDay, subjects, targets);
  }

  return {
    planTitle: 'Imported 30-Day Study Plan',
    targets,
  };
}

function parseLineTargets(line, dayNumber, subjects, out) {
  // Split pipe or semicolon separated segments if table-like, unless it's "Day | Subject | Chapter"
  const cleanLine = line.replace(/^[-•*]\s*/, '').trim();
  if (!cleanLine) return;

  if (cleanLine.includes('|')) {
    const cols = cleanLine.split('|').map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 2) {
      const subj = matchSubject(cols[0], subjects) || matchSubject(cleanLine, subjects);
      const subjName = subj ? subj.name : cols[0];
      const titleText = subj
        ? cols.filter((c) => c.toLowerCase() !== subj.name.toLowerCase()).join(' - ') || cleanLine
        : cols.slice(1).join(' - ');
      const chMatch = titleText.match(/\b(ch(?:apter)?\.?\s*\d+)\b/i);
      out.push({
        dayNumber,
        subjectName: subjName,
        chapterRef: chMatch ? chMatch[1] : '',
        title: titleText,
        notes: '',
      });
      return;
    }
  }

  // Handle "Geography: Chapter 1" or "Geography - Chapter 1"
  const colonIdx = cleanLine.indexOf(':');
  if (colonIdx > 0 && colonIdx < 35) {
    const left = cleanLine.slice(0, colonIdx).trim();
    const right = cleanLine.slice(colonIdx + 1).trim();
    const subj = matchSubject(left, subjects) || matchSubject(cleanLine, subjects);
    const chMatch = right.match(/\b(ch(?:apter)?\.?\s*\d+)\b/i);
    if (right) {
      out.push({
        dayNumber,
        subjectName: subj ? subj.name : left,
        chapterRef: chMatch ? chMatch[1] : '',
        title: right,
        notes: '',
      });
      return;
    }
  }

  const subj = matchSubject(cleanLine, subjects);
  const chMatch = cleanLine.match(/\b(ch(?:apter)?\.?\s*\d+)\b/i);
  out.push({
    dayNumber,
    subjectName: subj ? subj.name : subjects[0]?.name || 'General',
    chapterRef: chMatch ? chMatch[1] : '',
    title: cleanLine,
    notes: '',
  });
}
