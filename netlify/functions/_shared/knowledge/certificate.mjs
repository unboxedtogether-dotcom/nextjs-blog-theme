import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { BlendMode, PDFDocument, degrees, rgb, setCharacterSpacing } from 'pdf-lib';
import { ukLongDate } from '../../../../utils/knowledge/config.mjs';

// The Certificate of Achievement: one A4 portrait page with real, selectable
// text. Fonts and artwork are kept outside /public (see netlify.toml).

const hex = (value) => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
const blue = hex('#1843f4');
const ink = hex('#101a3d');
const muted = hex('#4b5675');
const orange = hex('#f29a1f');

const cache = new Map();
async function asset(name) {
  if (cache.has(name)) return cache.get(name);
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const base of [process.cwd(), path.join(here, '../../../..'), path.join(here, '../..'), path.join(here, '..')]) {
    try {
      const bytes = await fs.readFile(path.join(base, 'netlify/private/knowledge-challenge', name));
      cache.set(name, bytes);
      return bytes;
    } catch { /* try the next location */ }
  }
  throw new Error(`Certificate asset ${name} is missing from the function bundle.`);
}

// Fits a name on one line if it can, otherwise on two, without cutting it.
function fitName(name, font, width) {
  for (let size = 44; size >= 28; size -= 1) if (font.widthOfTextAtSize(name, size) <= width) return { size, lines: [name] };
  const words = name.split(' ');
  let best = [name];
  if (words.length > 1) {
    const options = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')]);
    const longest = (lines) => Math.max(...lines.map((line) => font.widthOfTextAtSize(line, 10)));
    best = options.reduce((a, b) => (longest(b) < longest(a) ? b : a));
  }
  let size = 34;
  while (size > 8 && best.some((line) => font.widthOfTextAtSize(line, size) > width)) size -= 0.5;
  return { size, lines: best };
}

export const supportedName = async (name) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const known = new Set((await doc.embedFont(await asset('certificate-serif.ttf'), { subset: true })).getCharacterSet());
  return [...name].every((letter) => known.has(letter.codePointAt(0)));
};

export async function buildCertificate({ name, completedAt, number, sample }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Certificate of Achievement – The Knowledge Challenge${sample ? ' (sample)' : ''}`);
  doc.setAuthor('Unboxed Together');
  doc.setSubject('For completing all 10 levels of The Knowledge Challenge');
  doc.setLanguage('en-GB');
  // The serif goes in whole and without joined letters such as “fi”. Otherwise
  // letters go missing or leave gaps on the finished page.
  const font = async (file, subset = true) => doc.embedFont(await asset(file), { subset, features: { liga: false, clig: false, dlig: false, calt: false } });
  const serif = await font('certificate-serif.ttf', false);
  const bold = await font('certificate-bold.ttf');
  const semi = await font('certificate-semibold.ttf');
  const text = await font('certificate-text.ttf');
  const logo = await doc.embedPng(await asset('certificate-logo.png'));
  const rosette = await doc.embedPng(await asset('certificate-rosette.png'));

  const [W, H] = [595.28, 841.89];
  const page = doc.addPage([W, H]);
  const centre = (value, y, face, size, color = ink, spacing = 0) => {
    const width = face.widthOfTextAtSize(value, size) + spacing * (value.length - 1);
    page.pushOperators(setCharacterSpacing(spacing));
    page.drawText(value, { x: (W - width) / 2, y, size, font: face, color });
    page.pushOperators(setCharacterSpacing(0));
  };
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.992, 0.953) });
  page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: blue, borderWidth: 2 });
  page.drawRectangle({ x: 32.5, y: 32.5, width: W - 65, height: H - 65, borderColor: blue, borderWidth: 0.7 });

  // Folded corner: the page behind, the peel, then a soft crease.
  const fold = 92;
  page.drawSvgPath(`M ${W - fold} 0 L ${W} 0 L ${W} ${fold} Z`, { x: 0, y: H, color: hex('#eef1fa') });
  page.drawSvgPath(`M ${W - fold - 2} 0 L ${W - fold + 6} ${fold - 12} Q ${W - fold + 8} ${fold - 7} ${W - fold + 13} ${fold - 6} L ${W} ${fold + 3} Z`, { x: 0, y: H, color: hex('#c9d0e6'), opacity: 0.55 });
  page.drawSvgPath(`M ${W - fold} 0 L ${W - fold + 7} ${fold - 15} Q ${W - fold + 9} ${fold - 9} ${W - fold + 15} ${fold - 8} L ${W} ${fold} Z`, { x: 0, y: H, color: orange });
  page.drawSvgPath(`M ${W - fold} 0 L ${W} ${fold} L ${W - fold * 0.52} ${fold * 0.55} Z`, { x: 0, y: H, color: hex('#ffc266'), opacity: 0.75 });

  const logoWidth = 104;
  page.drawImage(logo, { x: (W - logoWidth) / 2, y: 706, width: logoWidth, height: logoWidth * (logo.height / logo.width), blendMode: BlendMode.Multiply });
  centre('THE KNOWLEDGE CHALLENGE', 672, bold, 12.5, blue, 2.4);
  centre('Certificate of Achievement', 620, serif, 37);
  centre('Presented to', 584, text, 13.5, muted);

  const fitted = fitName(name, serif, 440);
  const step = fitted.size * 1.06;
  const top = 536 + (fitted.lines.length - 1) * step * 0.42;
  fitted.lines.forEach((line, index) => centre(line, top - index * step, serif, fitted.size, blue));
  const below = top - (fitted.lines.length - 1) * step;
  page.drawRectangle({ x: W / 2 - 60, y: below - 19, width: 120, height: 2.6, color: orange });
  centre('For completing all 10 levels', below - 50, semi, 16);
  centre('of The Knowledge Challenge by Unboxed Together', below - 70, text, 13, muted);

  const width = 196;
  const height = width * (rosette.height / rosette.width);
  page.drawImage(rosette, { x: (W - width) / 2, y: 148, width, height });

  const detail = (label, value, x, align) => {
    const at = (face, size, words) => (align === 'right' ? x - face.widthOfTextAtSize(words, size) : x);
    page.drawText(label, { x: at(text, 10.5, label), y: 128, size: 10.5, font: text, color: muted });
    page.drawText(value, { x: at(semi, 12, value), y: 111, size: 12, font: semi, color: ink });
  };
  detail('Completed', ukLongDate(completedAt), 62, 'left');
  detail('Achievement number', number, W - 62, 'right');
  page.drawLine({ start: { x: 62, y: 94 }, end: { x: W - 62, y: 94 }, thickness: 0.5, color: hex('#cfd6ee') });
  centre('This recognises completion of an educational challenge. It is not an accredited, clinical or professional qualification.', 76, text, 8.6, muted);
  centre('unboxedtogether.com', 58, semi, 9.5, blue);

  if (sample) {
    page.drawText('SAMPLE • PREVIEW', { x: 78, y: 176, size: 56, font: bold, color: blue, opacity: 0.085, rotate: degrees(52) });
    const words = 'SAMPLE • PREVIEW';
    const wide = bold.widthOfTextAtSize(words, 11) + 22;
    page.drawRectangle({ x: 46, y: H - 72, width: wide, height: 23, color: orange });
    page.drawText(words, { x: 57, y: H - 64.5, size: 11, font: bold, color: ink });
  }
  return doc.save();
}
