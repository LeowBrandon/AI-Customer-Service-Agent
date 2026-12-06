/* Hand-rolled SVG charts - no chart library, no CDN, no runtime dependency. */

const fmt = (value) => new Intl.NumberFormat('en-US').format(value);

function linePath(points) {
  if (!points.length) return '';
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
}

/* -------------------------------------------------------------------------- */
/* Area chart: conversations vs escalations                                    */
/* -------------------------------------------------------------------------- */

export function areaChart(series, { width = 620, height = 190 } = {}) {
  if (!series.length) return '<div class="muted">No data in this range.</div>';

  const pad = { top: 14, right: 10, bottom: 24, left: 30 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const max = Math.max(4, ...series.map((d) => d.conversations), ...series.map((d) => d.escalations));
  const yMax = Math.ceil(max / 2) * 2;
  const x = (i) => pad.left + (innerW * i) / Math.max(1, series.length - 1);
  const y = (v) => pad.top + innerH - (innerH * v) / yMax;

  const convPoints = series.map((d, i) => [x(i), y(d.conversations)]);
  const escPoints = series.map((d, i) => [x(i), y(d.escalations)]);

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const yy = pad.top + innerH * t;
      const label = Math.round(yMax * (1 - t));
      return `<line x1="${pad.left}" y1="${yy}" x2="${width - pad.right}" y2="${yy}" stroke="#1b2231" stroke-width="1"/>
              <text x="${pad.left - 8}" y="${yy + 3.5}" text-anchor="end" fill="#5a6780" font-size="9" font-family="ui-monospace, monospace">${label}</text>`;
    })
    .join('');

  const step = Math.max(1, Math.ceil(series.length / 7));
  const labelIndices = [];
  for (let i = 0; i < series.length; i += step) labelIndices.push(i);
  const last = series.length - 1;
  if (labelIndices[labelIndices.length - 1] !== last) {
    if (last - labelIndices[labelIndices.length - 1] < step) labelIndices.pop();
    labelIndices.push(last);
  }
  const labelSet = new Set(labelIndices);

  const xLabels = series
    .map((d, i) => {
      if (!labelSet.has(i)) return '';
      const date = new Date(`${d.date}T00:00:00`);
      const anchor = i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle';
      return `<text x="${x(i)}" y="${height - 6}" text-anchor="${anchor}" fill="#5a6780" font-size="9">${date.toLocaleDateString(
        'en-US',
        { month: 'short', day: 'numeric' },
      )}</text>`;
    })
    .join('');

  const areaPath = `${linePath(convPoints)} L ${x(series.length - 1)} ${pad.top + innerH} L ${pad.left} ${
    pad.top + innerH
  } Z`;

  const dots = convPoints
    .map(
      ([cx, cy], i) =>
        `<circle cx="${cx}" cy="${cy}" r="2.4" fill="#0f131c" stroke="#7d95ff" stroke-width="1.4"><title>${
          series[i].date
        }: ${series[i].conversations} conversations</title></circle>`,
    )
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block" role="img" aria-label="Conversation volume">
    <defs>
      <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#6d8bff" stop-opacity="0.30"/>
        <stop offset="1" stop-color="#6d8bff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${grid}
    ${xLabels}
    <path d="${areaPath}" fill="url(#areaFill)"/>
    <path d="${linePath(convPoints)}" fill="none" stroke="#7d95ff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${linePath(escPoints)}" fill="none" stroke="#fb7185" stroke-width="1.5" stroke-dasharray="3 3" stroke-linecap="round" stroke-linejoin="round"/>
    ${dots}
  </svg>`;
}

/* -------------------------------------------------------------------------- */
/* Donut                                                                       */
/* -------------------------------------------------------------------------- */

export function donut(items, { size = 168, thickness = 20 } = {}) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  if (!total) return '<div class="muted">No data yet.</div>';

  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let offset = 0;
  const segments = items
    .map((item) => {
      const fraction = item.count / total;
      const length = Math.max(0, fraction * circumference - 2.5);
      const dash = `${length} ${circumference - length}`;
      const circle = `<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="${item.color}" stroke-width="${thickness}"
        stroke-dasharray="${dash}" stroke-dashoffset="${-offset}" stroke-linecap="butt" transform="rotate(-90 ${center} ${center})">
        <title>${item.label}: ${item.count}</title></circle>`;
      offset += fraction * circumference;
      return circle;
    })
    .join('');

  const legend = items
    .slice(0, 6)
    .map(
      (item) => `<div class="dn-legend-row">
        <span class="dn-dot" style="background:${item.color}"></span>
        <span class="dn-label">${item.label}</span>
        <span class="dn-count">${item.count}</span>
      </div>`,
    )
    .join('');

  return `<div class="donut-wrap">
    <div class="donut-svg" style="width:${size}px;height:${size}px;position:relative;flex:none">
      <svg viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px;display:block">${segments}</svg>
      <div class="donut-center"><strong>${total}</strong><span>chats</span></div>
    </div>
    <div class="dn-legend">${legend}</div>
  </div>`;
}

/* -------------------------------------------------------------------------- */
/* Bars                                                                        */
/* -------------------------------------------------------------------------- */

export function barChart(items, { height = 150 } = {}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const width = items.length * 74 + 24;
  const bars = items
    .map((item, index) => {
      const h = Math.max(2, Math.round((item.count / max) * (height - 52)));
      const x = 16 + index * 74;
      const color = item.color || '#6d8bff';
      return `<g>
        <rect x="${x}" y="${height - 30 - h}" width="38" height="${h}" rx="6" fill="${color}" opacity="0.85"/>
        <text x="${x + 19}" y="${height - 36 - h}" text-anchor="middle" fill="#97a2b8" font-size="10.5">${item.count}</text>
        <text x="${x + 19}" y="${height - 13}" text-anchor="middle" fill="#5a6780" font-size="9.5">${item.label}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block" role="img" aria-label="Distribution">${bars}</svg>`;
}

/* -------------------------------------------------------------------------- */
/* Horizontal bars                                                             */
/* -------------------------------------------------------------------------- */

export function hBars(items, { empty = 'No escalations recorded.' } = {}) {
  if (!items.length) return `<div class="muted" style="padding:18px 0">${empty}</div>`;
  const max = Math.max(...items.map((i) => i.count));
  return `<div class="hbars">${items
    .slice(0, 6)
    .map(
      (item) => `<div class="hbar-row">
        <span class="hbar-label">${item.label}</span>
        <span class="hbar-track"><i style="width:${Math.round((item.count / max) * 100)}%"></i></span>
        <span class="hbar-count">${item.count}</span>
      </div>`,
    )
    .join('')}</div>`;
}

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                   */
/* -------------------------------------------------------------------------- */

export function sparkline(values, { width = 66, height = 24, color = '#6d8bff' } = {}) {
  if (!values.length) return '';
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => {
    const x = (width * i) / Math.max(1, values.length - 1);
    const y = height - (height - 3) * (v / max) - 1.5;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg viewBox="0 0 ${width} ${height}" style="width:${width}px;height:${height}px;display:block" aria-hidden="true">
    <polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>
  </svg>`;
}

export { fmt };
