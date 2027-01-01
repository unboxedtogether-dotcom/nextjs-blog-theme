import { CAMPAIGN } from './campaign.mjs';
// Everything the public Barcode Challenge page says beyond its layout. The
// complete challenge (instructions, nutrition, recipes and so on) is private:
// it lives in netlify/functions/_shared/challenge-content and is only sent by
// /api/barcode-challenge/content to confirmed participants. Never import that
// folder from a page or component: page scripts are public files.

export const faqs = [
  { q: 'When does the challenge start?', a: `We start together on ${CAMPAIGN.launchLabel} (midnight UK time). Register now so your guide and member area are ready on day one. If that date does not suit you, you can choose your own start date in My Barcode.` },
  { q: 'What if I cannot afford to shop at a farm shop?', a: 'You do not need to. Supermarket staples — eggs, oats, frozen vegetables, tinned beans and tomatoes, potatoes, rice and chicken thighs — are some of the best-value foods there are. The challenge is about reading labels and cooking simply, wherever you shop.' },
  { q: 'Can I buy food from supermarkets?', a: 'Yes. Shop where it suits your budget and routine. Local suppliers are worth exploring, not required.' },
  { q: 'Can I eat foods that have barcodes?', a: 'Yes. The barcode is a reminder to read the label, not a ban. Milk, plain oats, rice, tinned beans and frozen vegetables all have barcodes and all fit the challenge.' },
  { q: 'What if I do not cook very often?', a: 'Start with one meal a day. The three meals in the guide need no special skills, and the Sunday preparation guide shows how two hours can cover several days.' },
  { q: 'Can I participate as a vegetarian?', a: 'Yes. Use eggs, dairy, beans, lentils, tofu, nuts and seeds as your protein. Vegans can take part too; pay attention to vitamin B12, iodine, iron and omega-3 (see the NHS vegan diet guidance).' },
  { q: 'Can I adapt the challenge for my family?', a: 'Yes. The plate idea works for everyone; adjust portions for age and appetite. Children’s needs differ from adults’, so avoid restricting food groups for children.' },
  { q: 'What if I miss a day?', a: 'Nothing is lost. Missing a day, or eating something heavily processed, is not failure — just carry on. The challenge is about noticing, not perfection.' },
  { q: 'What if I do not notice a difference?', a: 'That is a valid and useful result. Please still tell us. Many things affect how we feel, and not everyone will notice a change.' },
  { q: 'Can I continue after 30 days?', a: 'Of course. Keep the changes that worked for you, and keep using your weekly check-ins if you find them useful.' },
  { q: 'What if I have an existing medical condition?', a: 'Talk to your GP, specialist or a registered dietitian before making substantial changes to what you eat, especially if you have diabetes, kidney disease, a digestive condition, a history of eating disorders, or are pregnant or breastfeeding. Never change prescribed medication because of this challenge.' },
  { q: 'How is my personal information used?', a: 'Joining records your participation, start date and guide downloads so we can show your dashboard. Health and wellbeing questions are optional and only stored with your separate, explicit consent. Only you and named Unboxed Together staff can see your individual answers; we never sell or share them. Team analytics are aggregated, and small groups are hidden. You can withdraw at any time. See our Privacy Policy for full details.' },
];

// When the public page's wording was last changed (used in search metadata).
export const PUBLIC_PAGE_UPDATED = '2027-01-01';

// The pages of the participant area, in reading order, described without
// giving their content away. `anchors` are the section links the public page
// used to have, so older shared links still land on the matching preview.
export const AREA_PATH = '/members/barcode-challenge';
export const participantSections = [
  { key: 'start', label: 'Start Here', icon: 'barcode', title: 'Your complete challenge guide', blurb: 'The full instructions, what each of the 30 days asks of you and your key check-points.', anchors: ['journey'] },
  { key: 'nutrition', label: 'Nutrition', icon: 'vitamins', title: 'What your body needs', blurb: 'Plain-English nutrition lessons, from protein and fibre to vitamins and minerals, with sources.', anchors: ['body'] },
  { key: 'gut', label: 'Gut & Additives', icon: 'gut', title: 'Your gut and food additives', blurb: 'How digestion and absorption work, and what is known — and not yet known — about additives.', anchors: ['gut', 'additives'] },
  { key: 'sourcing', label: 'Food Sourcing', icon: 'soil', title: 'Where your food comes from', blurb: 'Soil, feed and farming explained, with questions to take to your local producers.', anchors: ['source'] },
  { key: 'meals', label: 'Meals & Prep', icon: 'plate', title: 'Plate Builder, recipes and Sunday prep', blurb: 'An interactive Plate Builder, simple recipes, a weekend preparation plan and a printable shopping checklist.', anchors: ['plate', 'recipes', 'sunday-prep'] },
  { key: 'swaps', label: 'Food Swaps', icon: 'leaf', title: 'The food swap library', blurb: 'Practical, budget-aware alternatives to everyday convenience products.', anchors: ['swaps'] },
  { key: 'labels', label: 'Label Explorer', icon: 'label', title: 'The interactive Label Explorer', blurb: 'Take a food label apart, ingredient by ingredient, and learn what to look for.', anchors: ['labels'] },
];
export const sectionHref = (key) => `${AREA_PATH}/${key}`;

// What joining adds, for the join and rejoin panels.
export const unlocks = [
  'The full 30-day instructions and your printable Free Information Guide',
  'Nutrition, gut health, additive and food sourcing lessons',
  'The Plate Builder, Label Explorer, recipes, food swaps and Sunday prep plan',
  'A printable shopping checklist',
  'My Barcode: your start date, calendar, optional check-ins and results',
];

export const howItWorks = [
  { title: 'Create your free account', body: 'It takes about a minute. Confirm your email and the link brings you straight back here.' },
  { title: 'Join the challenge', body: 'One clear click adds My Barcode to your member area and unlocks every resource.' },
  { title: 'Prepare, then begin', body: 'Explore everything before you start. Begin with everyone in January or choose your own date.' },
  { title: 'Notice what changes', body: 'Follow your 30 days at your own pace, with optional check-ins and a certificate at the end.' },
];
