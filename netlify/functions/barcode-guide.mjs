import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getUser } from '@netlify/identity';
import { ensureProfile, withMemberAccess } from './_shared/member-access.mjs';
import { loadChallenge, loadParticipant, logEvent } from './_shared/challenge-store.mjs';
import { CHALLENGE_ID } from '../../utils/barcode-challenge/schedule.mjs';
import { addFreeChallengeGuide, FREE_GUIDE } from './_shared/education.mjs';

// The full printable guide and the completion certificate. Both are built on
// the server for a signed-in participant only; the guide images live outside
// /public (see netlify.toml included_files), so there is no public URL to share.

const noStore = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' };
const A4 = [595.28, 841.89];
const guideFiles = ['barcode-guide-front.png', 'barcode-guide-back.png'];

async function readPrivateAsset(name) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), 'netlify/private/barcode-guide', name),
    path.join(here, '../private/barcode-guide', name),
    path.join(here, '../../netlify/private/barcode-guide', name),
  ];
  for (const candidate of candidates) {
    try { return await fs.readFile(candidate); } catch { /* try the next location */ }
  }
  throw new Error(`Guide asset ${name} is missing from the function bundle.`);
}

let guideCache = null;
export async function buildGuide(version) {
  if (guideCache?.version === version) return guideCache.bytes;
  const doc = await PDFDocument.create();
  doc.setTitle('Barcode Challenge — Free Information Guide');
  doc.setAuthor('Unboxed Together');
  doc.setSubject('Understand your food. Understand yourself.');
  doc.setKeywords(['Unboxed Together', 'Barcode Challenge', version]);
  for (const file of guideFiles) {
    const image = await doc.embedPng(await readPrivateAsset(file));
    const page = doc.addPage(A4);
    // The artwork is A4 proportioned (1414 x 2000), so it fills the page exactly.
    page.drawImage(image, { x: 0, y: 0, width: A4[0], height: A4[1] });
  }
  const bytes = await doc.save();
  guideCache = { version, bytes };
  return bytes;
}

const hex = (value) => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
const clean = (value) => String(value ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();

async function buildCertificate(name, completedAt) {
  const doc = await PDFDocument.create();
  doc.setTitle('Certificate of completion — The 30-Day Barcode Challenge');
  const [width, height] = [A4[1], A4[0]]; // landscape
  const page = doc.addPage([width, height]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const blue = hex('#1843f4');
  const navy = hex('#14182b');
  const amber = hex('#ee9f27');
  const grey = hex('#5b5f68');
  const centre = (text, y, font, size, color) => {
    const value = clean(text);
    page.drawText(value, { x: (width - font.widthOfTextAtSize(value, size)) / 2, y, size, font, color });
  };

  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: blue, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: width - 68, height: height - 68, borderColor: hex('#dfe4fa'), borderWidth: 1 });

  // Wordmark in the flyer's style: U, B and T in blue.
  const word = 'UNBOXED  TOGETHER';
  const size = 30;
  let x = (width - bold.widthOfTextAtSize(word, size) - 3 * word.length) / 2;
  for (const [index, char] of [...word].entries()) {
    page.drawText(char, { x, y: height - 100, size, font: bold, color: [0, 2, 9].includes(index) ? blue : navy });
    x += bold.widthOfTextAtSize(char, size) + 3;
  }

  page.drawRectangle({ x: width / 2 - 170, y: height - 150, width: 340, height: 30, color: amber });
  centre('CERTIFICATE OF COMPLETION', height - 141, bold, 15, rgb(1, 1, 1));
  centre('This certifies that', height - 205, regular, 15, grey);
  centre(name || 'Unboxed Together member', height - 250, bold, 34, navy);
  centre('took part in and completed', height - 290, regular, 15, grey);
  centre('THE 30-DAY BARCODE CHALLENGE', height - 330, bold, 24, blue);
  centre('Understand your food. Understand yourself.', height - 358, regular, 13, grey);
  const date = new Date(completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
  centre(`Completed on ${date}`, height - 400, bold, 14, navy);

  page.drawLine({ start: { x: 150, y: 110 }, end: { x: 360, y: 110 }, thickness: 1, color: grey });
  page.drawLine({ start: { x: width - 360, y: 110 }, end: { x: width - 150, y: 110 }, thickness: 1, color: grey });
  const founder = (text, cx, y, font, s) => page.drawText(text, { x: cx - font.widthOfTextAtSize(text, s) / 2, y, size: s, font, color: navy });
  founder('Lee Jones', 255, 92, bold, 13);
  founder('Founder, Unboxed Together', 255, 77, regular, 10);
  founder('Trisha Britton, RN', width - 255, 92, bold, 13);
  founder('Co-Founder, Unboxed Together', width - 255, 77, regular, 10);
  centre('This certificate recognises taking part in an educational challenge. It is not a medical or professional qualification.', 50, regular, 9, grey);
  return doc.save();
}

export default async function barcodeGuide(request) {
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to download the guide.' }, { status: 401, headers: noStore });
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  await ensureProfile(user);
  const url = new URL(request.url);
  const isCertificate = url.pathname.endsWith('/certificate');
  const inline = url.searchParams.get('disposition') === 'inline';

  const result = await withMemberAccess(user.id, async (query) => {
    const participant = await loadParticipant(query, user.id);
    if (!participant || participant.status === 'withdrawn') return { status: 403, error: 'Join the free challenge to download the guide.' };
    if (isCertificate) {
      if (participant.status !== 'completed') return { status: 403, error: 'The certificate is available once you have completed the challenge.' };
      const [profile] = await query('SELECT display_name FROM profiles WHERE id = $1', [user.id]);
      await logEvent(query, user.id, 'certificate_downloaded');
      return { certificate: { name: profile?.display_name, completedAt: participant.completed_at } };
    }
    const challenge = await loadChallenge(query);
    await logEvent(query, user.id, inline ? 'guide_viewed' : 'guide_downloaded', challenge.current_guide_version);
    if (!participant.first_guide_download_at) {
      await query('UPDATE challenge_participants SET first_guide_download_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2 AND first_guide_download_at IS NULL', [user.id, CHALLENGE_ID]);
    }
    return { version: challenge.current_guide_version };
  });
  if (result.error) return Response.json({ error: result.error }, { status: result.status, headers: noStore });

  const bytes = result.certificate
    ? await buildCertificate(clean(result.certificate.name), result.certificate.completedAt)
    : await buildGuide(result.version);
  if (!result.certificate) await addFreeChallengeGuide(user.id).catch(() => console.error(`Could not add ${FREE_GUIDE} to library`));
  const filename = result.certificate ? 'barcode-challenge-certificate.pdf' : 'unboxed-together-30-day-barcode-challenge.pdf';
  return new Response(bytes, {
    headers: {
      ...noStore,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
      Vary: 'Cookie',
    },
  });
}

export const config = { path: ['/api/barcode-challenge/guide', '/api/barcode-challenge/certificate'] };
