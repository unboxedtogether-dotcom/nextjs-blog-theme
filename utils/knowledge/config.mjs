// The Knowledge Challenge: names and rules shared by the pages, the server
// and the tests. Nothing here is a question, an answer or a secret.

export const LEVELS = [
  'The Curious Consumer', 'The Label Reader', 'The Ingredient Investigator', 'The Informed Shopper', 'The Food Detective',
  'The Nutrition Explorer', 'The Critical Thinker', 'The Knowledge Seeker', 'Beyond the Label', 'Unboxed',
].map((name, index) => ({ level: index + 1, name }));
export const levelName = (level) => LEVELS[level - 1]?.name || '';

export const CATEGORIES = [
  'Everyday food', 'Additives', 'Possible effects', 'Daily needs', 'Fats and oils', 'Protein and sugars', 'Digestion', 'Sleep and energy',
  'Food labels', 'Food processing and evidence',
];

export const FINAL_LEVEL = 10;
export const VISITOR_MAX_LEVEL = 2;
export const DAILY_SIZE = 5;
export const PRACTICE_SIZE = 5;
export const BREAK_EVERY = 10;
export const FRIEND_LINK_DAYS = 7;
// Fewer answers than this on a topic is not enough to call it strong or weak.
export const MIN_TOPIC_ANSWERS = 5;

export const perCategory = (level) => (level === FINAL_LEVEL ? 5 : 1);
export const roundSize = (level) => perCategory(level) * CATEGORIES.length;
export const passMark = (level) => (level === FINAL_LEVEL ? 45 : 8);

// Six ways to present a question. All of them keep the four choices.
export const VISUALS = {
  open_wrapper: 'Open the wrapper',
  spot_ingredient: 'Spot the ingredient',
  compare_products: 'Compare two products',
  turn_pack: 'Turn the pack around',
  portion: 'Work out a real portion',
  claim: 'Fact or fiction',
};
// Products that may be named by the optional asset_key column. The pictures,
// their sizes and the automatic matching live in products.mjs.
export { PRODUCT_KEYS as ASSETS } from './products.mjs';

// The feature exists only on previews. Production, and any context we do not
// recognise, is off.
export const PREVIEW_CONTEXTS = ['deploy-preview', 'branch-deploy', 'dev', 'dev-server'];

const ukParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
export const ukDay = (now = new Date()) => ukParts.format(now);
export const ukLongDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
export const ukDateTime = (value) => new Date(value).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const countWord = (value) => words[value] || String(value);

// What a player still needs after a round that did not pass.
export function retryMessage(level, score) {
  const short = passMark(level) - score;
  const goal = level === FINAL_LEVEL ? 'to complete the challenge' : `to unlock Level ${level + 1}`;
  return `${countWord(short)} more correct ${short === 1 ? 'answer' : 'answers'} ${goal}.`;
}
