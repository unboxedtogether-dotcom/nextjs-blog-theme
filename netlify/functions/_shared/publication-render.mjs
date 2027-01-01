import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('pdfjs-dist/package.json'));
Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });

export async function openPublication(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false, enableXfa: false,
    standardFontDataUrl: join(root, 'standard_fonts') + sep, cMapUrl: join(root, 'cmaps') + sep, wasmUrl: join(root, 'wasm') + sep }).promise;
}

export async function contentsOf(doc) {
  const links = [];
  async function walk(items, depth = 0) {
    for (const item of items || []) {
      if (links.length >= 250) break;
      try {
        const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
        const reference = dest?.[0];
        const index = typeof reference === 'number' ? reference : reference ? await doc.getPageIndex(reference) : -1;
        if (index >= 0 && index < doc.numPages) links.push({ title: item.title, page: index + 1, depth });
      } catch { /* skip malformed or non-page links */ }
      if (depth < 5) await walk(item.items, depth + 1);
    }
  }
  await walk(await doc.getOutline());
  return links;
}

// The bitmap excludes annotations. Return only navigation for this authorised page,
// using coordinates relative to the final image including the licence strip.
async function pageLinks(doc, page, viewport, width, height) {
  const links = [];
  const annotations = await page.getAnnotations().catch(() => []);
  for (const item of annotations.slice(0, 200)) {
    if (item.subtype !== 'Link' || item.hidden || item.noView || !item.rect) continue;
    try {
      const [x1,y1] = viewport.convertToViewportPoint(item.rect[0],item.rect[1]);
      const [x2,y2] = viewport.convertToViewportPoint(item.rect[2],item.rect[3]);
      const x = Math.max(0,Math.min(x1,x2));
      const y = Math.max(0,Math.min(y1,y2));
      const w = Math.min(viewport.width,Math.max(x1,x2))-x;
      const h = Math.min(viewport.height,Math.max(y1,y2))-y;
      if (!(w > 0 && h > 0)) continue;
      const rect = [x/width,y/height,w/width,h/height];
      if (item.dest) {
        const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
        const ref = dest?.[0];
        const index = Number.isInteger(ref) ? ref : ref && await doc.getPageIndex(ref);
        if (Number.isInteger(index) && index >= 0 && index < doc.numPages) links.push({ rect, page:index+1 });
      } else if (item.url && item.url.length <= 2048) {
        const url = new URL(item.url);
        if (url.protocol === 'https:' && !url.username && !url.password) links.push({rect,href:url.href});
      }
    } catch { /* Ignore unsupported links. They must never prevent reading. */ }
  }
  return links;
}

export async function renderPublicationPage(doc, number, licence = null) {
  const page = await doc.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, 1500 / Math.max(base.width, base.height)) });
  const width = Math.ceil(viewport.width);
  const height = Math.ceil(viewport.height);
  const margin = licence ? 55 : 0;
  const canvas = createCanvas(width, height + margin);
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context, canvas, viewport, annotationMode: 0 }).promise;
  const text = (await page.getTextContent()).items.map((item) => `${item.str || ''}${item.hasEOL ? '\n' : ' '}`).join('').trim();
  if (licence) {
    const line = `© Unboxed Together Ltd · Library Licence: ${licence}`;
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(-Math.PI / 9);
    context.fillStyle = 'rgba(40,55,75,0.13)';
    context.font = 'bold 24px sans-serif';
    context.textAlign = 'center';
    context.fillText(line, 0, 0, width * 0.86);
    context.restore();
    context.fillStyle = '#f2f4f8';
    context.fillRect(0, height, width, margin);
    context.fillStyle = '#24314b';
    context.font = '15px sans-serif';
    context.textAlign = 'center';
    context.fillText(line, width / 2, height + 22, width - 20);
    context.fillText('Licensed for individual use · Unauthorised reproduction or distribution prohibited.', width / 2, height + 42, width - 20);
  }
  const links = await pageLinks(doc,page,viewport,width,height+margin);
  return { links, image: canvas.toBuffer('image/png').toString('base64'), text, width, height:height+margin };
}
