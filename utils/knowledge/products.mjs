import { PICTURES } from './pictures.mjs';

// The reusable product library. Each product has a closed and an opened
// picture of the same pack from the same angle. Names describe the product
// only, so a file name or an address can never hint at an answer.
//
// To add a product: put both pictures in public/images/knowledge-challenge/food,
// add their shape to pictures.mjs and add one line here. `words` are looked for
// in the question, `motion` is how it opens and `cut` is how far down the
// picture, as a percentage, the lid or seal reaches.
export const PRODUCTS = {
  pack: { name: 'Unboxed pack', motion: 'unwrap', cut: 100, words: [] },
  bar: { name: 'Cereal bar', motion: 'tear', cut: 34, words: ['cereal bar', 'oat bar', 'flapjack', 'protein bar', 'snack bar', 'energy bar', 'granola bar', 'nut bar', 'fruit bar', 'bar'] },
  yoghurt: { name: 'Yoghurt', motion: 'peel', cut: 38, words: ['yoghurt', 'yogurt', 'fromage frais', 'skyr', 'kefir'] },
  bottle: { name: 'Drink', motion: 'twist', cut: 16, words: ['soft drink', 'fizzy drink', 'sports drink', 'squash', 'cordial', 'juice', 'smoothie', 'lemonade', 'cola', 'bottled drink', 'drink'] },
  water: { name: 'Water', motion: 'twist', cut: 16, words: ['drinking water', 'bottled water', 'mineral water', 'spring water', 'glass of water', 'tap water', 'hydration', 'hydrated', 'dehydration', 'dehydrated'] },
  can: { name: 'Drinks can', motion: 'ring', cut: 16, words: ['energy drink', 'drinks can', 'canned drink'] },
  hot_drink: { name: 'Hot drink', motion: 'lift', cut: 24, words: ['coffee', 'tea', 'green tea', 'black tea', 'herbal tea', 'hot chocolate', 'espresso', 'latte', 'cappuccino'] },
  cereal_box: { name: 'Cereal box', motion: 'flaps', cut: 20, words: ['breakfast cereal', 'cereal box', 'box of cereal', 'cornflakes', 'corn flakes', 'muesli', 'granola', 'porridge oats', 'cereal'] },
  crisps: { name: 'Crisps', motion: 'tear', cut: 28, words: ['crisps', 'crisp', 'crisp packet', 'packet of crisps', 'tortilla chips', 'corn chips', 'popcorn'] },
  spread: { name: 'Spread', motion: 'lift', cut: 48, words: ['spread', 'butter', 'margarine', 'spreadable butter', 'vegetable spread', 'low-fat spread'] },
  tin: { name: 'Tinned food', motion: 'ring', cut: 26, words: ['tin', 'tinned', 'soup', 'canned', 'baked beans', 'chickpeas'] },
  jar: { name: 'Food jar', motion: 'twist', cut: 28, words: ['peanut butter', 'almond butter', 'nut butter', 'jam', 'marmalade', 'preserve', 'honey', 'chutney', 'pasta sauce', 'curry sauce', 'mayonnaise', 'pickle', 'jar'] },
  oil: { name: 'Cooking oil', motion: 'twist', cut: 16, words: ['cooking oil', 'olive oil', 'extra virgin olive oil', 'vegetable oil', 'sunflower oil', 'rapeseed oil', 'seed oil', 'salad dressing', 'dressing', 'vinaigrette'] },
  bread: { name: 'Bread', motion: 'lift', cut: 28, words: ['bread', 'loaf', 'toast', 'wholemeal bread', 'white bread', 'sourdough', 'bread roll', 'slice of bread', 'bagel'] },
  fruit: { name: 'Fresh fruit', motion: 'fade', cut: 100, words: ['fresh fruit', 'whole fruit', 'fruit', 'apple', 'banana', 'orange', 'strawberry', 'berry', 'pear', 'grape'] },
  vegetables: { name: 'Fresh vegetables', motion: 'fade', cut: 100, words: ['fresh vegetables', 'vegetable', 'broccoli', 'carrot', 'pepper', 'tomato', 'salad', 'leafy greens'] },
  carton: { name: 'Milk carton', motion: 'twist', cut: 34, words: ['milk', 'semi-skimmed milk', 'whole milk', 'skimmed milk', 'oat milk', 'soya milk', 'almond milk', 'plant milk', 'oat drink', 'soya drink', 'almond drink', 'milkshake', 'carton'] },
  chocolate: { name: 'Chocolate', motion: 'tear', cut: 34, words: ['chocolate bar', 'bar of chocolate', 'chocolate', 'milk chocolate', 'dark chocolate', 'confectionery', 'sweets'] },
};
export const PRODUCT_KEYS = Object.keys(PRODUCTS);
export const NEUTRAL = 'pack';
export const pictureFor = (key) => ({ key: PRODUCTS[key] ? key : NEUTRAL, ...(PRODUCTS[key] || PRODUCTS[NEUTRAL]), ...(PICTURES[key] || PICTURES[NEUTRAL]) });

// Words that contain a product’s name but are about something else.
const elsewhere = ['banana snack', 'fruit snack', 'apple snack', 'bar code', 'sugar snap', 'orange juice', 'apple juice', 'fruit juice', 'oil spill', 'tomato ketchup', 'tomato sauce', 'black pepper', 'white pepper', 'salt and pepper', 'spread out', 'spread across', 'spread over', 'biscuit', 'chocolate biscuit', 'chocolate milk', 'bread flour', 'raise the bar', 'fruit flavour', 'strawberry flavour', 'orange flavour', 'banana flavour', 'vegetable oil'];
const phrases = PRODUCT_KEYS.flatMap((key) => PRODUCTS[key].words.map((word) => [word, key]));
const known = new Map(phrases);
for (const word of elsewhere) if (!known.has(word)) known.set(word, { 'orange juice': 'bottle', 'apple juice': 'bottle', 'fruit juice': 'bottle' }[word] || null);
const plural = (word) => (/(?:s|x|ch|sh)$/.test(word) ? `${word}(?:es)?` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}(?:y|ies)` : /(?:tomato|potato)$/.test(word) ? `${word}(?:es)?` : `${word}s?`);
const finder = new RegExp(`(?<![a-z-])(${[...known.keys()].sort((a, b) => b.length - a.length).map(plural).join('|')})(?![a-z-])`, 'g');
const singular = (found) => [found, found.replace(/ies$/, 'y'), found.replace(/es$/, ''), found.replace(/s$/, '')].find((word) => known.has(word));

const clean = (text) => String(text || '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ')
  // “a can of…” is a product; “can” on its own is nearly always a verb.
  .replace(/\b(?:a|the|this|one|per|each|whole|made-up|\d+ ?ml) can\b(?! (?:be|have|it|you|we|i|they|also|help|make|only))/g, 'drinks can');

// What a label lists or says is about its contents, not about which product it
// is: “an oat bar lists: oats, honey” is a bar, not a jar of honey.
const subject = (text) => String(text || '').replace(/[“"][^”"]*[”"]/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/:[^.?!]*/g, ' ').replace(/\b(?:lists?|contains?|made with|flavoured with)\b[^.?!]*/gi, ' ');

// The one product a piece of text is about, or null. Two different products
// means there is no safe choice, so neither is shown.
export function matchProduct(text) {
  // Nothing in the library is frozen food, so a tin or a fresh bowl would mislead.
  if (/\bfrozen\b/i.test(text)) return null;
  const found = new Set();
  for (const [word] of clean(text).matchAll(finder)) { const key = known.get(singular(word)); if (key) found.add(key); }
  return found.size === 1 ? [...found][0] : null;
}

// Chooses the picture for a question. An asset_key in the sheet always wins.
// Otherwise only the wording already on screen is read: never the choices,
// the key, the answer or the explanation, so a picture cannot give one away.
export function chooseProduct({ assetKey = null, question = '', visualType = null, facts = null }) {
  if (PRODUCTS[assetKey]) return { asset: assetKey };
  const both = visualType === 'compare_products' && facts?.length >= 2 ? facts.slice(0, 2).map(([name]) => matchProduct(name)) : [];
  if (both[0] && both[1] && both[0] !== both[1]) return { asset: both[0], pair: both };
  // Only one side is known: showing it twice, or beside a plain pack, would favour one.
  if (Boolean(both[0]) !== Boolean(both[1])) return { asset: NEUTRAL };
  // A claim is often only a quotation, so there the quoted words count too.
  return { asset: matchProduct(subject(question)) || (visualType === 'claim' && matchProduct(question)) || NEUTRAL };
}

// ---- Portions --------------------------------------------------------------

const units = { kg: ['g', 1000], g: ['g', 1], l: ['ml', 1000], litre: ['ml', 1000], litres: ['ml', 1000], ml: ['ml', 1], halves: ['half', 1] };
const quantity = (facts, name) => {
  const text = facts?.find(([label]) => label.toLowerCase() === name)?.[1] || '';
  const found = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(text);
  if (!found) return null;
  const unit = found[2].trim().toLowerCase();
  const [base, times] = units[unit] || [unit.replace(/s$/, ''), 1];
  return { text, size: Number(found[1]) * times, unit: base };
};
// The pack, one serving, and how many whole servings fit. The count is for
// after an answer: before it, only `pack` and `serving` go on the screen.
export function portions(facts) {
  const pack = quantity(facts, 'pack size');
  const serving = quantity(facts, 'serving');
  if (!pack || !serving || !serving.size || pack.unit !== serving.unit) return null;
  const exact = pack.size / serving.size;
  const count = Math.floor(exact + 1e-9);
  return { pack: pack.text, serving: serving.text, count, whole: Math.abs(exact - count) < 1e-9 };
}

// A shared-out pack only helps when servings are what was asked about.
export const asksServings = (question) => /\b(?:servings?|portions?)\b/i.test(question || '');

// Which printed line an answer is about: the one whose figure is in the
// answer, then the one named in the explanation. Used only after an answer.
export function litFact(facts, { answer = '', explanation = '' }) {
  const has = (text, part) => part.length > 1 && new RegExp(`(?<![\\w.])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i').test(text);
  // “of which sugars” is part of the line above it, so it is the closer match.
  const part = /^of which\s+/i;
  const pick = (test) => {
    const all = facts.map((fact, index) => (fact[1] && test(fact) ? index : -1)).filter((index) => index >= 0);
    const parts = all.filter((index) => part.test(facts[index][0]));
    return all.length === 1 ? all[0] : parts.length === 1 ? parts[0] : -1;
  };
  const bare = (name) => name.replace(part, '');
  for (const test of [([name]) => has(answer, bare(name)), ([, value]) => has(answer, value), ([name]) => has(explanation, bare(name)), ([, value]) => has(explanation, value)]) { const at = pick(test); if (at >= 0) return at; }
  return -1;
}
