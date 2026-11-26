import { chartBuckets, stats } from './domain.js';

export function recapData(actions, anchor, period) {
  const days = chartBuckets(actions, anchor, period);
  const firstDay = new Date(`${days[0].date}T12:00:00`);
  return {
    days,
    offset: period === 'month' ? (firstDay.getDay() + 6) % 7 : 0,
    summary: stats(actions),
    changesTried: actions.filter(action => action.source === 'next-step').length,
    highlight: actions.reduce((latest, action) => !latest || action.date > latest.date ? action : latest, null),
  };
}

function escapeXml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[<>&"]/g, character => entities[character]);
}

export function recapSvg({ actions, anchor, period, dateLabel, demo }) {
  const { days, offset, summary, changesTried, highlight } = recapData(actions, anchor, period);
  const labels = period === 'day' ? [] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const tiles = days.map(({ total, date }, index) => {
    const position = index + offset;
    const x = 81 + (position % 7) * 132;
    const y = 733 + Math.floor(position / 7) * 66;
    const label = date.slice(-2).replace(/^0/, '');
    const tileColor = total > 1 ? '#f4d583' : total ? '#d5f38c' : '#405746';
    return `<rect x="${x}" y="${y}" width="120" height="54" rx="12" fill="${tileColor}"/>
      <text x="${x + 18}" y="${y + 34}" fill="${total ? '#243c2f' : '#f1e7fd'}" font-size="23">${label}</text>`;
  }).join('');
  const highlightText = Array.from(highlight?.title || '');
  const title = escapeXml(highlightText.length > 62 ? `${highlightText.slice(0, 61).join('')}…` : highlightText.join(''));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-labelledby="recap-title">
    <title id="recap-title">Climate Wrapped · ${escapeXml(dateLabel)}${demo ? ' · Fictional demo' : ''}</title>
    <rect width="1080" height="1350" rx="48" fill="#243c2f"/>
    <g font-family="Arial,sans-serif">
      <text x="82" y="120" font-weight="bold" fill="#f1e7fd" font-size="54">Climate Wrapped</text>
      <text x="84" y="172" fill="#f1e7fd" font-size="27">${escapeXml(dateLabel)}${demo ? ' · Fictional demo' : ''}</text>
      <text x="71" y="444" fill="#d5f38c" font-weight="bold" font-size="240">${summary.total}</text>
      <text x="84" y="520" fill="#f1e7fd" font-size="47">${summary.total === 1 ? 'action' : 'actions'} logged</text>
      <text x="84" y="585" fill="#f4d583" font-size="32">${summary.days} ${summary.days === 1 ? 'day' : 'days'} with an action${changesTried ? ` · ${changesTried} ${changesTried === 1 ? 'change tried' : 'changes tried'}` : ''}</text>
      <path d="M82 642h916" stroke="#66806c" stroke-width="2"/>
      ${labels.map((label, index) => `<text x="${141 + index * 132}" y="703" fill="#f1e7fd" text-anchor="middle" font-size="21">${label}</text>`).join('')}
      ${tiles}
      ${title ? `<text x="84" y="1206" fill="#f4d583" font-size="23">From your journal</text><text x="84" y="1251" fill="#f1e7fd" font-size="29">${title}</text>` : ''}
    </g>
  </svg>`;
}
