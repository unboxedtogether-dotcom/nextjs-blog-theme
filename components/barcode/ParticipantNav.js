import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { AREA_PATH, participantSections, sectionHref } from '../../utils/barcode-challenge/public-content.mjs';
import { Icon } from './Ui';

// Moves between the challenge dashboard and its resources.
export default function ParticipantNav({ current = '' }) {
  const list = useRef(null);
  // On a phone the row scrolls sideways: bring the current page into view.
  useEffect(() => {
    const active = list.current?.querySelector('[aria-current]');
    if (active) list.current.scrollLeft = active.offsetLeft - list.current.offsetLeft - 16;
  }, [current]);
  return (
    <nav className="bc-area-nav" aria-label="My Barcode sections">
      <ul ref={list}>
        <li><Link href={AREA_PATH} aria-current={current ? undefined : 'page'}><Icon name="calendar" size={18} />My Dashboard</Link></li>
        {participantSections.map((item) => (
          <li key={item.key}><Link href={sectionHref(item.key)} aria-current={current === item.key ? 'page' : undefined}><Icon name={item.icon} size={18} />{item.label}</Link></li>
        ))}
      </ul>
    </nav>
  );
}
