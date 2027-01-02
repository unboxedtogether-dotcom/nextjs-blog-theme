import { chooseProduct } from './products.mjs';

// Made-up results and questions for the sample screens. They are fixed words
// on a page: opening them reads no record and changes no score.

const base = { mode: 'level', modeName: 'Level round', level: 1, levelName: 'The Curious Consumer', batch: null, date: '02/01/2027, 14:32', total: 10, sample: true, demo: true, draft: false, canShare: true, strongest: null };
export const sampleReceipts = {
  'receipt-pass': {
    ...base, id: 'sample-pass', score: 9, passed: true, headline: 'Level 1 passed', badge: { level: 1, name: 'The Curious Consumer', isNew: true }, unlocked: 2, next: 'Level 2 unlocked: The Label Reader.',
    learnt: 'Labels describe the amount stated, so adjust it for what you actually eat.', gotRight: ['Everyday food', 'Additives', 'Food labels'], revisit: 'Protein and sugars', takeaway: 'Look at the first three ingredients. They usually make up most of what you are buying.',
  },
  'receipt-retry': {
    ...base, id: 'sample-retry', score: 7, passed: false, headline: 'So close', badge: null, unlocked: null, next: 'One more correct answer to unlock Level 2.',
    learnt: '“Use by” is about safety. “Best before” is about quality, such as taste and texture.', gotRight: ['Everyday food', 'Daily needs', 'Digestion'], revisit: 'Food labels', takeaway: 'Use the “per 100 g” column when you compare. Portion sizes can differ from pack to pack.',
  },
};

const links = [{ url: 'https://www.gov.uk/food-labelling-and-packaging', host: 'gov.uk' }];
const make = (type, category, question, options, key, explanation, asset, facts = null, didYouKnow = null) => ({
  question: { position: 3, v: type, level: 1, category, question, options: Object.fromEntries(options.map((text, index) => ['ABCD'[index], text])), visual: { type, ...chooseProduct({ assetKey: asset, question, visualType: type, facts }), facts } },
  reveal: { position: 3, key, answer: options['ABCD'.indexOf(key)], explanation, didYouKnow, evidenceType: 'Fictional example', links },
});
export const sampleDesigns = [
  make('open_wrapper', 'Everyday food', 'A made-up oat bar lists: oats, honey, seeds, salt. Which is there the most of?', ['Honey', 'Salt', 'Oats', 'Seeds'], 'C', 'Ingredients are listed in order of weight, heaviest first. Oats come first on this made-up label.', null, null, 'The order is worked out from the weight of each ingredient when the food was made.'),
  make('spot_ingredient', 'Food labels', 'Which of these made-up ingredients is an allergen that a UK label must make stand out?', ['Water', 'Milk', 'Salt', 'Sunflower seeds'], 'B', 'Milk is one of the 14 allergens that must be emphasised in the ingredients list, often in bold type.', null),
  make('compare_products', 'Fats and oils', 'Which made-up spread has more fat, weight for weight?', ['Spread A', 'Spread B', 'They are equal', 'You cannot tell'], 'A', 'Both figures are per 100 g, so they can be compared directly.', null, [['Spread A', 'Fat 60 g per 100 g'], ['Spread B', 'Fat 30 g per 100 g']]),
  make('turn_pack', 'Protein and sugars', 'Turn this made-up pack around. What does “of which sugars” tell you?', ['The sugars are extra, on top of the carbohydrate', 'The sugars are included in the carbohydrate', 'The sugars are only in the coating', 'The sugars are a daily limit'], 'B', '“Of which” shows a part of the line above it. The sugars are already counted inside the carbohydrate.', null, [['Per 100 g', ''], ['Carbohydrate', '60 g'], ['of which sugars', '12 g']]),
  make('portion', 'Digestion', 'This made-up cereal comes in a 400 g box. How many 50 g servings is that?', ['4', '6', '8', '10'], 'C', 'Eight servings of 50 g make 400 g.', null, [['Pack size', '400 g'], ['Serving', '50 g']]),
  make('claim', 'Food processing and evidence', 'What is the most useful first question to ask about this made-up claim?', ['How many people were asked?', 'What colour is the wrapper?', 'Who drew the poster?', 'Is it on offer?'], 'A', 'Nine out of ten could mean nine hundred people or just nine.', null, [['On the poster', 'Nine out of ten people loved our bar!']]),
];

// The picture for each of these is chosen from its wording, as in a real round.
export const sampleProducts = [
  make('open_wrapper', 'Food labels', 'A made-up yoghurt says it is a “source of protein”. Where is the actual figure printed?', ['On the nutrition panel', 'On the lid only', 'On the shelf', 'Nowhere'], 'A', 'The nutrition panel gives protein per 100 g, so the claim can be checked.', null),
  make('spot_ingredient', 'Everyday food', 'A made-up oat bar lists four ingredients. Which one is there to add sweetness?', ['Oats', 'Honey', 'Salt', 'Vanilla'], 'B', 'Honey is mostly sugars, so it is the one that sweetens this made-up bar.', null),
  make('turn_pack', 'Protein and sugars', 'This made-up yoghurt shows sugars per 100 g. How much is in 200 g?', ['5 g', '10 g', '15 g', '20 g'], 'B', 'The panel says of which sugars 5 g per 100 g. Two lots of 100 g make 10 g.', null, [['Per 100 g', ''], ['Carbohydrate', '7 g'], ['of which sugars', '5 g'], ['Protein', '4 g']]),
  make('portion', 'Sleep and energy', 'A made-up energy drink holds 500 ml. A serving is 250 ml. How many servings are in it?', ['1', '2', '3', '4'], 'B', 'Two servings of 250 ml make 500 ml.', null, [['Pack size', '500 ml'], ['Serving', '250 ml']]),
  make('claim', 'Fats and oils', 'A made-up packet of crisps says “30% less fat”. What do you need to know first?', ['The flavour', 'The shape of the crisps', '30% less than what', 'The colour of the bag'], 'C', '“Less” is a comparison, so you need to know what it is being compared with.', null, [['On the front', '30% less fat']]),
  make('open_wrapper', 'Digestion', 'Someone says one good night’s sleep proves their new routine works. What is the fairest reply?', ['One night is enough proof if it felt very different from usual', 'One night cannot show the cause, because many other things changed too', 'Routines never make any difference to anybody', 'Only the brand of pillow matters'], 'B', 'One night is one result. Comparing many nights, with and without the change, says much more.', null),
];
