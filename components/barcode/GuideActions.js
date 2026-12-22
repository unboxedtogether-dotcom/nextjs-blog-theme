import { useRef, useState } from 'react';
import { Icon } from './Ui';

import { downloadGuide } from '../../utils/analytics.mjs';

export const GUIDE_URL = '/api/barcode-challenge/guide';
const PUBLIC_PAGE = 'https://unboxedtogether.com/barcode-challenge';

// Download, view, print and share for enrolled participants. The PDF comes
// from an authenticated function; sharing always points at the public page,
// so friends join themselves rather than receiving the file.
export default function GuideActions({ compact = false }) {
  const frame = useRef(null);
  const [message, setMessage] = useState('');

  const print = () => {
    setMessage('Preparing the guide for printing…');
    const iframe = frame.current;
    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setMessage('');
      } catch {
        window.open(`${GUIDE_URL}?disposition=inline`, '_blank', 'noopener');
        setMessage('The guide opened in a new tab. Use your browser’s print button there.');
      }
    };
    iframe.src = `${GUIDE_URL}?disposition=inline&print=${Date.now()}`;
  };

  const share = async () => {
    const data = { title: 'The 30-Day Barcode Challenge', text: 'Could a different food shop change how you feel? Join the free 30-Day Barcode Challenge with Unboxed Together.', url: PUBLIC_PAGE };
    try {
      if (navigator.share) { await navigator.share(data); return; }
      await navigator.clipboard.writeText(PUBLIC_PAGE);
      setMessage('Link copied. Anyone you share it with can join for free.');
    } catch (error) {
      if (error?.name !== 'AbortError') setMessage(`Share this link: ${PUBLIC_PAGE}`);
    }
  };

  return (
    <div className={`bc-guide-actions ${compact ? 'is-compact' : ''}`}>
      <a className="ut-btn ut-btn--primary" href={GUIDE_URL} download onClick={(event) => downloadGuide(event, 'unboxed-together-30-day-barcode-challenge.pdf', true, setMessage)}><Icon name="download" size={20} /> Download Free Information Guide</a>
      <a className="ut-btn ut-btn--secondary" href={`${GUIDE_URL}?disposition=inline`} target="_blank" rel="noopener"><Icon name="eye" size={20} /> View Free Information Guide<span className="sr-only"> (opens in a new tab)</span></a>
      <button className="ut-btn ut-btn--secondary" type="button" onClick={print}><Icon name="print" size={20} /> Print Free Information Guide</button>
      <button className="ut-btn ut-btn--secondary" type="button" onClick={share}><Icon name="share" size={20} /> Share the challenge</button>
      <iframe ref={frame} title="Printable guide" className="bc-print-frame" aria-hidden="true" tabIndex={-1} />
      <p className="bc-guide-actions__status" role="status" aria-live="polite">{message}</p>
    </div>
  );
}
