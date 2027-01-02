import { pictureFor } from '../../utils/knowledge/products.mjs';
import s from './knowledge.module.css';

// Original artwork. Product pictures come in closed and opened pairs (see
// utils/knowledge/products.mjs). Names describe the picture only.

const strokes = {
  'Everyday food': 'M6 9h12l-1 11H7L6 9Zm3 0V7a3 3 0 0 1 6 0v2',
  Additives: 'M10 4h4M11 4v6l-5 8a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-8V4M8.5 15h7',
  'Possible effects': 'M4 13h4l2-6 4 11 2-5h4',
  'Daily needs': 'M12 4v3m0 10v3M4 12h3m10 0h3M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  'Fats and oils': 'M12 4c3 4 5 6.500 5 9.500a5 5 0 0 1-10 0C7 10.500 9 8 12 4Z',
  'Protein and sugars': 'M5 8l7-4 7 4v8l-7 4-7-4V8Zm0 0 7 4 7-4m-7 4v8',
  Digestion: 'M9 4v5a3 3 0 0 0 3 3 3 3 0 0 1 3 3v1a4 4 0 0 1-8 0',
  'Sleep and energy': 'M19 14a7.500 7.500 0 1 1-9-9 6 6 0 0 0 9 9Z',
  'Food labels': 'M4 6v12M7 6v12M10 6v12M13 6v12M16 6v12M20 6v12',
  'Food processing and evidence': 'M10.500 16a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11Zm4-1.500L20 20',
};
export const TopicIcon = ({ category, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={strokes[category] || strokes['Everyday food']} /></svg>
);

const img = '/images/knowledge-challenge';
// Decorative, so it is hidden from screen readers and never describes an answer.
/* eslint-disable @next/next/no-img-element */
export const Picture = ({ name, width, height, className, eager = false }) => <img src={`${img}/${name}.webp`} width={width} height={height} alt="" className={className} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable="false" />;
export const Badge = ({ level, className, size = 460, locked = false }) => <img src={`${img}/badge-${level}.webp`} width={size} height={Math.round(size * 0.987)} alt="" className={`${className || ''}${locked ? ` ${s.badgeLocked}` : ''}`} loading="lazy" decoding="async" draggable="false" />;
/* eslint-enable @next/next/no-img-element */

// One product picture. The size is known before it loads, so nothing jumps.
const source = (key, state, size) => `${img}/food/${key}-${state}${size}.webp`;
/* eslint-disable @next/next/no-img-element */
const Shot = ({ item, state, className, eager = true, ...rest }) => (
  <img src={source(item.key, state, '')} srcSet={`${source(item.key, state, '')} 1x, ${source(item.key, state, '-2x')} 2x`} width={item.width} height={item.height} alt="" className={className} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable="false" {...rest} />
);
/* eslint-enable @next/next/no-img-element */
const shape = (item) => ({ '--ratio': item.width / item.height, '--shift': `${item.shift}%`, '--cut': `${item.cut}%` });

export function Product({ kind, eager = true }) {
  const item = pictureFor(kind);
  return <span className={s.product} style={shape(item)}><Shot item={item} state="closed" eager={eager} /></span>;
}

// The same product, opening. The closed picture lies exactly over the opened
// one; its lid or seal moves away and the rest gives way underneath.
export function Opening({ kind, eager = true, children = null }) {
  const item = pictureFor(kind);
  return (
    <span className={`${s.product} ${s.opening} ${s[`m_${item.motion}`]}`} style={shape(item)}>
      <Shot item={item} state="open" eager={eager} className={s.openShot} />
      {children}
      <span className={s.shutBody} aria-hidden="true"><Shot item={item} state="closed" eager={eager} /></span>
      <span className={s.shutLid} aria-hidden="true"><Shot item={item} state="closed" eager={eager} /></span>
      {item.motion === 'unwrap' && <span className={s.curl} aria-hidden="true" />}
    </span>
  );
}

// Fetches the opened picture while the question is being read, for this
// product only, so the reveal never waits for it.
export function preloadOpened(kind) {
  const { key } = pictureFor(kind);
  const ahead = new window.Image();
  ahead.srcset = `${source(key, 'open', '')} 1x, ${source(key, 'open', '-2x')} 2x`;
  ahead.src = source(key, 'open', '');
}

// A barcode with no meaning: the same bars every time, tied to nobody.
export const Barcode = ({ className }) => (
  <svg className={className} viewBox="0 0 220 44" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {[2, 1, 3, 1, 1, 4, 2, 1, 1, 3, 2, 1, 4, 1, 2, 2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 1, 2, 3, 1, 1, 2, 4, 1, 1, 3, 2, 1, 2, 1, 3, 1].reduce((all, width, index) => {
      const x = all.x; all.bars.push(<rect key={index} x={x} y="0" width={width} height="44" fill="currentColor" />); all.x = x + width + (index % 3 === 0 ? 4 : 2.600); return all;
    }, { x: 2, bars: [] }).bars}
  </svg>
);
