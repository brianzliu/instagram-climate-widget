export const chartColors = ['#cfa5e1', '#ff88aa', '#ffda80', '#b8e197', '#79aceb', '#f6aa77', '#8ad9bf', '#e8a3cf', '#b6b5f1', '#eedb9c', '#addceb', '#ebac99'];

const ink = '#333d0e';
const fullTurn = 2 * Math.PI;
const startAngle = Math.PI / 45;
const radius = 135;
const centerX = 198;
const percentage = new Intl.NumberFormat('en', {
  style: 'percent',
  maximumFractionDigits: 1,
  roundingMode: 'halfEven',
});

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, fullTurn);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.stroke();
}

function drawSliceLabel(ctx, centerY, slice) {
  const angle = slice.start + slice.span / 2;
  const distance = slice.span === fullTurn ? 0 : radius * (slice.span < 0.55 ? 0.65 : 0.53);
  const x = Math.cos(angle) * distance;
  const y = Math.sin(angle) * distance;

  for (let size = 39; size >= 18; size--) {
    ctx.font = `600 ${size}px "Chart Fredoka", sans-serif`;
    const textWidth = ctx.measureText(slice.text).width;
    const corners = [-1, 1].flatMap(side => [-1, 1].map(vertical => [
      x + side * (textWidth / 2 + 3), y + vertical * (size * 0.38 + 3),
    ]));
    const fits = corners.every(([dx, dy]) => {
      const delta = Math.atan2(dy, dx) - angle;
      const offset = Math.atan2(Math.sin(delta), Math.cos(delta));
      return Math.hypot(dx, dy) < radius - 4 && Math.abs(offset) < slice.span / 2;
    });
    if (!fits) continue;
    ctx.fillStyle = ink;
    ctx.fillText(slice.text, centerX + x, centerY + y);
    break;
  }
}

export function drawPieChart(canvas, rows) {
  const values = rows.map(row => Number(row.value));
  const max = Math.max(...values);
  const total = values.reduce((sum, value) => sum + value / max, 0);
  let angle = startAngle;
  const slices = rows.map((row, index) => {
    const share = values[index] / max / total;
    const span = share * fullTurn;
    const slice = { ...row, start: angle, span, text: percentage.format(share) };
    angle += span;
    return slice;
  });

  const ctx = canvas.getContext('2d');
  const percentFont = '600 26px "Chart Fredoka", sans-serif';
  const labelFont = '600 24px "Chart Fredoka", sans-serif';
  ctx.font = percentFont;
  const percentWidth = Math.max(...slices.map(slice => ctx.measureText(slice.text).width));
  ctx.font = labelFont;
  const labelWidth = Math.max(...slices.map(slice => ctx.measureText(slice.label).width));
  const percentX = 59 + percentWidth / 2;
  const labelX = 64 + percentWidth;
  const legendWidth = Math.max(232, Math.ceil(labelX + labelWidth * 0.78 + 12));
  const legendHeight = 26 + 37 * slices.length;
  const legendX = 357;
  const width = Math.max(656, legendX + legendWidth + 40);
  const height = Math.max(348, legendHeight + 60);
  const centerY = height / 2 + 8;
  const legendY = centerY - legendHeight / 2 + 4;
  const scale = 3;
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#faf2ce';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ink;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;

  const visible = slices.filter(slice => slice.span > 0);
  if (visible.length === 1) {
    circle(ctx, centerX, centerY, radius, visible[0].color);
  } else {
    for (const slice of visible) {
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, slice.start, slice.start + slice.span);
      ctx.closePath();
      ctx.fillStyle = slice.color;
      ctx.fill();
    }
    for (const slice of visible) {
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(centerX + radius * Math.cos(slice.start), centerY + radius * Math.sin(slice.start));
      ctx.stroke();
    }
    circle(ctx, centerX, centerY, radius);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const slice of visible) drawSliceLabel(ctx, centerY, slice);

  ctx.beginPath();
  ctx.roundRect(legendX, legendY, legendWidth, legendHeight, 37);
  ctx.fillStyle = '#fff8e5';
  ctx.fill();
  ctx.stroke();

  ctx.lineWidth = 4;
  for (const [index, slice] of slices.entries()) {
    const y = legendY + 31.5 + 37 * index;
    circle(ctx, legendX + 39, y, 16, slice.color);
    ctx.fillStyle = ink;
    ctx.font = percentFont;
    ctx.textAlign = 'center';
    ctx.fillText(slice.text, legendX + percentX, y);
    ctx.font = labelFont;
    ctx.textAlign = 'left';
    ctx.fillText(slice.label, legendX + labelX, y, legendWidth - labelX - 12);
  }
}
