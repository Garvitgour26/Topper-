// Clean, zero-dependency crisp SVG interactive charts

export function renderDonutChart(pct, label = 'Completed', sublabel = '') {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const r = 44;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return `
    <div class="donut-wrap">
      <svg viewBox="0 0 110 110" class="donut-svg">
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="11" />
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="#16a34a" stroke-width="11"
          stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
          stroke-linecap="round" transform="rotate(-90 55 55)" />
        <text x="55" y="53" text-anchor="middle" class="donut-pct">${clamped}%</text>
        <text x="55" y="68" text-anchor="middle" class="donut-lbl">${label}</text>
      </svg>
      ${sublabel ? `<div class="donut-sub">${sublabel}</div>` : ''}
    </div>
  `;
}

/**
 * Grouped bar chart comparing Planned vs Actual study hours over 7 days
 */
export function renderPlannedVsActualChart(series) {
  if (!series || !series.length) return '<div class="empty-mini">No study time logged yet.</div>';
  const maxVal = Math.max(
    1,
    ...series.map((d) => Math.max(Number(d.plannedHours || 0), Number(d.actualHours || 0)))
  );
  const w = 520;
  const h = 190;
  const padL = 32;
  const padB = 28;
  const padT = 16;
  const chartH = h - padB - padT;
  const groupW = (w - padL - 16) / series.length;

  let bars = '';
  for (let i = 0; i < series.length; i++) {
    const item = series[i];
    const x0 = padL + i * groupW + groupW * 0.16;
    const bw = Math.max(8, groupW * 0.28);
    const pH = (item.plannedHours / maxVal) * chartH;
    const aH = (item.actualHours / maxVal) * chartH;

    bars += `
      <g>
        <rect x="${x0}" y="${padT + chartH - pH}" width="${bw}" height="${pH}" rx="3" fill="#cbd5e1">
          <title>${item.date}: Planned ${item.plannedHours}h</title>
        </rect>
        <rect x="${x0 + bw + 3}" y="${padT + chartH - aH}" width="${bw}" height="${aH}" rx="3" fill="#16a34a">
          <title>${item.date}: Actual ${item.actualHours}h</title>
        </rect>
        <text x="${x0 + bw}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#64748b">${item.label}</text>
      </g>
    `;
  }

  // Horizontal grid lines
  let grid = '';
  for (let t = 0; t <= 2; t++) {
    const val = ((maxVal / 2) * t).toFixed(1).replace(/\.0$/, '');
    const y = padT + chartH - (chartH / 2) * t;
    grid += `
      <line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="#f1f5f9" stroke-width="1" />
      <text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="10" fill="#94a3b8">${val}h</text>
    `;
  }

  return `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="svg-chart">
        ${grid}
        ${bars}
      </svg>
      <div class="chart-legend">
        <span><i class="legend-dot" style="background:#cbd5e1"></i> Planned Hours</span>
        <span><i class="legend-dot" style="background:#16a34a"></i> Actual Studied Hours</span>
      </div>
    </div>
  `;
}

/**
 * 30-day monthly study hours sparkbar chart
 */
export function renderMonthlyHoursChart(series) {
  if (!series || !series.length) return '<div class="empty-mini">No monthly study logs yet.</div>';
  const maxVal = Math.max(1, ...series.map((d) => Number(d.actualHours || 0)));
  const w = 540;
  const h = 150;
  const padL = 28;
  const padB = 24;
  const padT = 12;
  const chartH = h - padB - padT;
  const slotW = (w - padL - 10) / series.length;

  let bars = '';
  series.forEach((d, idx) => {
    const x = padL + idx * slotW + 2;
    const bw = Math.max(4, slotW - 4);
    const bh = (d.actualHours / maxVal) * chartH;
    const fill = d.actualHours > 0 ? '#16a34a' : '#e2e8f0';
    const minBarH = d.actualHours > 0 ? Math.max(3, bh) : 2;
    bars += `
      <rect x="${x}" y="${padT + chartH - minBarH}" width="${bw}" height="${minBarH}" rx="2" fill="${fill}">
        <title>${d.date}: ${d.actualHours}h studied</title>
      </rect>
    `;
    if (idx % 5 === 0 || idx === series.length - 1) {
      bars += `<text x="${x + bw / 2}" y="${h - 6}" text-anchor="middle" font-size="9" fill="#64748b">${d.label}</text>`;
    }
  });

  return `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="svg-chart">
        <line x1="${padL}" y1="${padT}" x2="${w - 8}" y2="${padT}" stroke="#f1f5f9" />
        <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" font-size="9" fill="#94a3b8">${maxVal.toFixed(0)}h</text>
        <text x="${padL - 4}" y="${padT + chartH}" text-anchor="end" font-size="9" fill="#94a3b8">0h</text>
        ${bars}
      </svg>
    </div>
  `;
}
