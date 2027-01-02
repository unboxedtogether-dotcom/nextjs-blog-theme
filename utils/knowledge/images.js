// Draws the downloadable receipt and the share card in the browser. Nothing
// is uploaded. The share card takes only a score and a level, so it cannot
// carry a name, a topic or an answer.

const BLUE = '#1843f4';
const INK = '#14182b';
const ORANGE = '#f29a1f';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const BARS = [2, 1, 3, 1, 1, 4, 2, 1, 1, 3, 2, 1, 4, 1, 2, 2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 1, 2, 3, 1, 1, 2, 4, 1, 1, 3, 2, 1, 2, 1, 3, 1];

const loadImage = (src) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; });
const toBlob = (canvas) => new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be made.'))), 'image/png'); });
const headingFont = async () => {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-heading') || 'sans-serif';
  await document.fonts.load(`800 40px ${family}`).catch(() => {});
  return family;
};

function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    while (ctx.measureText(line).width > width) {
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut -= 1;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  return lines;
}
function barcode(ctx, x, y, width, height, color = INK) {
  const total = BARS.reduce((sum, bar, index) => sum + bar + (index % 3 === 0 ? 4 : 2.6), 0);
  let at = x;
  ctx.fillStyle = color;
  BARS.forEach((bar, index) => { const unit = width / total; ctx.fillRect(at, y, bar * unit, height); at += (bar + (index % 3 === 0 ? 4 : 2.6)) * unit; });
}

// The lines on the receipt, shared by the page and the picture.
export function receiptLines(slip) {
  const rows = [['Date', slip.date], ['Mode', slip.modeName]];
  if (slip.batch) rows.push(['Batch', slip.batch]);
  else if (slip.level) rows.push(['Level', `${slip.level}. ${slip.levelName}`]);
  const notes = [];
  if (slip.badge) notes.push(['Badge earned', `Level ${slip.badge.level}, ${slip.badge.name}`]);
  if (slip.learnt) notes.push(['One thing learnt', slip.learnt]);
  if (slip.strongest) notes.push(['Strongest topic so far', slip.strongest]);
  else if (slip.gotRight.length) notes.push(['You got these right', slip.gotRight.join(', ')]);
  if (slip.revisit) notes.push(['Worth another look', slip.revisit]);
  if (slip.takeaway) notes.push(['Take it shopping', slip.takeaway]);
  notes.push(['Next step', slip.next]);
  return { rows, notes, stamp: slip.draft ? 'PREVIEW • DRAFT' : slip.sample ? 'SAMPLE • PREVIEW' : slip.demo ? 'DEMO • FICTIONAL QUESTIONS' : 'PREVIEW' };
}

export async function receiptImage(slip) {
  const family = await headingFont();
  const logo = await loadImage('/images/brand/unboxed-together-horizontal.png');
  const W = 1080;
  const pad = 190;
  const inner = W - pad * 2;
  const { rows, notes, stamp } = receiptLines(slip);
  const scratch = document.createElement('canvas').getContext('2d');
  scratch.font = `30px ${MONO}`;
  const blocks = notes.map(([title, text]) => [title, wrap(scratch, text, inner)]);
  const rowBlocks = rows.map(([title, text]) => [title, wrap(scratch, text, inner - 190)]);
  const height = 1010 + rowBlocks.reduce((sum, [, lines]) => sum + lines.length * 42, 0) + blocks.reduce((sum, [, lines]) => sum + 62 + lines.length * 40, 0) + 250;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BLUE; ctx.fillRect(0, 0, W, height);

  const left = pad - 60; const right = W - pad + 60; const top = 90; const bottom = height - 100;
  ctx.save(); ctx.shadowColor = 'rgba(4,12,70,.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
  ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(right, top); ctx.lineTo(right, bottom);
  for (let x = right, up = true; x > left; x -= 20, up = !up) ctx.lineTo(Math.max(left, x - 20), bottom + (up ? 18 : 0));
  ctx.closePath(); ctx.fillStyle = '#fffdf3'; ctx.fill(); ctx.restore();
  const shade = ctx.createLinearGradient(left, 0, right, 0);
  shade.addColorStop(0, 'rgba(90,80,40,.10)'); shade.addColorStop(0.08, 'rgba(90,80,40,0)'); shade.addColorStop(0.92, 'rgba(90,80,40,0)'); shade.addColorStop(1, 'rgba(90,80,40,.10)');
  ctx.fillStyle = shade; ctx.fillRect(left, top, right - left, bottom - top);
  const slot = ctx.createLinearGradient(0, 62, 0, 104);
  slot.addColorStop(0, '#f5f7fc'); slot.addColorStop(0.35, '#aab3c8'); slot.addColorStop(0.5, '#1a2140'); slot.addColorStop(0.62, '#8d97b0'); slot.addColorStop(1, '#eef1f8');
  ctx.fillStyle = slot; ctx.beginPath(); ctx.roundRect(left - 50, 62, right - left + 100, 42, 21); ctx.fill();

  ctx.textAlign = 'center';
  let y = 150;
  const logoWidth = 190;
  // Multiplied, so the logo’s white background takes the colour of the paper.
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(logo, (W - logoWidth) / 2, y, logoWidth, logoWidth * (logo.height / logo.width)); y += 178;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = INK; ctx.font = `800 38px ${family}`; ctx.fillText('The Knowledge Challenge', W / 2, y); y += 44;
  ctx.font = `700 24px ${MONO}`; ctx.fillStyle = '#8a4700'; ctx.fillText(stamp, W / 2, y); y += 34;
  const rule = () => { ctx.fillStyle = '#8b8f9f'; for (let x = pad; x < W - pad; x += 14) { ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); } y += 46; };
  rule();
  ctx.font = `30px ${MONO}`;
  for (const [title, lines] of rowBlocks) {
    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.fillText(title, pad, y); ctx.textAlign = 'right';
    for (const line of lines) { ctx.fillText(line, W - pad, y); y += 42; }
  }
  y -= 8; rule(); ctx.textAlign = 'center';
  y += 138; ctx.fillStyle = BLUE; ctx.font = `800 190px ${family}`; ctx.fillText(`${slip.score}/${slip.total}`, W / 2, y); y += 26;
  ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.roundRect(W / 2 - 170, y, 340, 14, 7); ctx.fill(); y += 72;
  ctx.fillStyle = INK; ctx.font = `800 44px ${family}`; ctx.fillText(slip.headline, W / 2, y); y += 40; rule();
  ctx.textAlign = 'left';
  for (const [title, lines] of blocks) {
    ctx.fillStyle = BLUE; ctx.font = `700 28px ${MONO}`; ctx.fillText(title.toUpperCase(), pad, y); y += 40;
    ctx.fillStyle = INK; ctx.font = `30px ${MONO}`; for (const line of lines) { ctx.fillText(line, pad, y); y += 40; }
    y += 22;
  }
  y -= 10; rule();
  barcode(ctx, pad + 90, y - 12, inner - 180, 96); y += 128;
  ctx.textAlign = 'center'; ctx.fillStyle = INK; ctx.font = `30px ${MONO}`; ctx.fillText('unboxedtogether.com', W / 2, y);
  return toBlob(canvas);
}

export async function shareImage({ score, total, level, levelName, sample = false, badge = false }) {
  const family = await headingFont();
  const [logo, medal] = await Promise.all([loadImage('/images/knowledge-challenge/logo-white.png'), loadImage(`/images/knowledge-challenge/${badge ? `badge-${level}` : 'wrapper-hero'}.webp`)]);
  const S = 1080;
  const canvas = Object.assign(document.createElement('canvas'), { width: S, height: 1350 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BLUE; ctx.fillRect(0, 0, S, 1350);
  ctx.drawImage(logo, 72, 64, 190, 190 * (logo.height / logo.width));
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `800 66px ${family}`; ctx.fillText('The Knowledge', 72, 306); ctx.fillText('Challenge', 72, 378);
  if (badge) ctx.drawImage(medal, 300, 430, 480, 480 * (medal.height / medal.width));
  else ctx.drawImage(medal, 470, 250, 640, 640 * (medal.height / medal.width));
  ctx.textAlign = badge ? 'center' : 'left';
  const x = badge ? S / 2 : 72;
  if (badge) { ctx.font = `800 64px ${family}`; ctx.fillText(level === 10 ? 'All 10 levels complete' : `Level ${level} passed`, x, 1010); }
  else { ctx.font = `800 210px ${family}`; ctx.fillText(`${score}/${total}`, x, 1000); ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.roundRect(78, 1030, 360, 16, 8); ctx.fill(); ctx.fillStyle = '#fff'; }
  ctx.font = `700 38px ${family}`; ctx.fillText(level ? `Level ${level}: ${levelName}` : levelName || '', x, badge ? 1070 : 1112);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(72, 1164, S - 144, 112, 56); ctx.fill();
  ctx.fillStyle = BLUE; ctx.textAlign = 'center'; ctx.font = `800 40px ${family}`; ctx.fillText('What’s really in your food? Your turn.', S / 2, 1234);
  ctx.fillStyle = '#fff'; ctx.font = `700 26px ${family}`; ctx.fillText(sample ? 'SAMPLE • PREVIEW  ·  unboxedtogether.com' : 'unboxedtogether.com', S / 2, 1318);
  return toBlob(canvas);
}
