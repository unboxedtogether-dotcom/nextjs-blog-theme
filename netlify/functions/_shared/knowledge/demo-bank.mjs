// The fictional demo bank. Every product, label and headline below is made up
// for testing the game. None of it comes from the real question sheet. It is
// laid out in the same columns as the sheet and goes through the same checks.

const LABELS = 'https://www.gov.uk/food-labelling-and-packaging';
const FSA = 'https://www.food.gov.uk/';
const C = {
  everyday: 'Everyday food', additives: 'Additives', effects: 'Possible effects', daily: 'Daily needs', fats: 'Fats and oils', protein: 'Protein and sugars',
  digestion: 'Digestion', sleep: 'Sleep and energy', labels: 'Food labels', processing: 'Food processing and evidence',
};

// [level, category, question, options, key, explanation, did you know, extras]
const questions = [
  [1, C.everyday, 'A made-up oat bar lists its ingredients as: oats, honey, sunflower seeds, salt. Which ingredient is there the most of?', ['Honey', 'Salt', 'Oats', 'Sunflower seeds'], 'C',
    'Ingredients on a UK label are listed in order of weight, heaviest first. Oats come first on this made-up label, so there are more oats than anything else.', 'The order is worked out from the weight of each ingredient when the food was made.',
    { visual: 'spot_ingredient', asset: 'bar', tip: 'Look at the first three ingredients. They usually make up most of what you are buying.' }],
  [1, C.everyday, 'Two made-up soups sit side by side. Soup One is 40% tomatoes and Soup Two is 72% tomatoes. What can you say for certain?', ['Soup Two has more tomatoes for its weight', 'Soup Two tastes better', 'Soup One is older', 'Soup One costs more'], 'A',
    'The percentage tells you how much of the product is that ingredient by weight. It says nothing about taste, age or price.', 'When a label names or pictures an ingredient, its percentage often has to be shown.',
    { visual: 'compare_products', asset: 'tin', data: 'Soup One: Tomatoes 40% | Soup Two: Tomatoes 72%', tip: 'Comparing two similar products? Find the percentage beside the main ingredient.' }],
  [1, C.additives, 'On a made-up label you read: “Emulsifier (sunflower lecithin)”. What is the word “Emulsifier” telling you?', ['The brand name', 'The job the additive does in the food', 'The country it came from', 'How much was used'], 'B',
    'Additives are listed with the job they do, followed by their name or E number. Here the job is emulsifier and the additive is sunflower lecithin.', 'The same additive can be shown by its name on one pack and its E number on another.',
    { visual: 'turn_pack', asset: 'carton', data: 'Ingredients: Water, cocoa, emulsifier (sunflower lecithin), salt', tip: 'Read the word before the bracket. It tells you why the additive is there.' }],
  [1, C.additives, 'A made-up drink lists “colour (beetroot red)”. Which word tells you the job of the ingredient in the brackets?', ['Beetroot', 'Red', 'Drink', 'Colour'], 'D',
    '“Colour” is the job. The name inside the brackets is the ingredient doing that job.', null, { asset: 'bottle' }],
  [1, C.effects, 'A made-up poster says: “Nine out of ten people loved our bar!” Which question is the most useful first check?', ['How many people were asked?', 'What colour is the wrapper?', 'Who drew the poster?', 'Is the bar on offer?'], 'A',
    'Nine out of ten could mean nine hundred people or just nine. Knowing how many were asked, and how they were chosen, tells you how much weight to give the claim.', 'Small groups can give very different answers from one day to the next, just by chance.',
    { visual: 'claim', asset: 'bar', data: 'On the poster: Nine out of ten people loved our bar!' }],
  [1, C.effects, 'A friend ate a made-up snack and felt cheerful an hour later. What does that one story prove about the snack?', ['It makes everyone cheerful', 'It works only in the afternoon', 'Nothing certain on its own', 'It is better than lunch'], 'C',
    'One person’s experience cannot show what caused it. Lots of other things happened in that hour too.', null, {}],
  [1, C.daily, 'A made-up label says one portion gives “25% of an adult’s reference intake” for salt. How much of the daily amount is left?', ['25%', '75%', '100%', '50%'], 'B',
    'The full reference intake is 100%. If one portion uses 25%, then 75% is left for everything else that day.', 'Reference intakes on labels are a guide for an average adult, not a personal target.',
    { visual: 'turn_pack', asset: 'jar', data: 'Per portion: Salt | Adult reference intake: 25%', tip: 'Check whether the percentage is for the whole pack or for one portion.' }],
  [1, C.daily, 'A made-up pack of 6 crackers says “Serving: 2 crackers”. How many servings are in the pack?', ['2', '6', '12', '3'], 'D',
    'Six crackers divided into servings of two makes three servings.', null, { visual: 'portion', asset: 'pack', data: 'Pack size: 6 crackers | Serving: 2 crackers' }],
  [1, C.fats, 'On a made-up label, “Fat 12 g, of which saturates 3 g” is printed per 100 g. What does “of which” mean?', ['The 3 g is extra, on top of the 12 g', 'The 3 g is included in the 12 g', 'The 3 g is a daily limit', 'The 3 g is only in the packaging'], 'B',
    '“Of which” shows a part of the line above it. The 3 g of saturates is already counted inside the 12 g of fat.', 'Labels use the same wording for sugars, which are counted inside carbohydrate.', { visual: 'turn_pack', asset: 'tin', data: 'Per 100 g: | Fat: 12 g | of which saturates: 3 g' }],
  [1, C.fats, 'Made-up Spread A has 60 g of fat per 100 g. Made-up Spread B has 30 g per 100 g. How does A compare with B, weight for weight?', ['Half as much fat', 'The same amount of fat', 'Twice as much fat', 'Ten times as much fat'], 'C',
    'Both figures are per 100 g, so they can be compared directly. 60 g is twice 30 g.', null, { visual: 'compare_products', asset: 'jar', data: 'Spread A: Fat 60 g per 100 g | Spread B: Fat 30 g per 100 g', tip: 'Use the “per 100 g” column when you compare. Portion sizes can differ from pack to pack.' }],
  [1, C.protein, 'A made-up yoghurt says “10 g protein per pot”. You eat half a pot. How much protein is that?', ['5 g', '10 g', '20 g', '2 g'], 'A',
    'Half of 10 g is 5 g. Labels describe the amount stated, so adjust it for what you actually eat.', null, { visual: 'portion', asset: 'jar', data: 'Pack size: 2 halves | Serving: 1 half' }],
  [1, C.protein, 'A made-up bar lists “sugar, honey and glucose syrup” as three separate ingredients. What is worth noticing?', ['Only the sugar counts', 'Honey is not an ingredient', 'The bar has no oats', 'Several of them add sugars to the bar'], 'D',
    'Sugar, honey and glucose syrup all add sugars. Listed separately, each can appear lower down than one combined total would.', 'The “of which sugars” line on the back gives one total figure.', { asset: 'bar', tip: 'Scan the whole ingredients list, then check the “of which sugars” line for the total.' }],
  [1, C.digestion, 'A made-up cereal has 8 g of fibre per 100 g. Your bowl holds 50 g. How much fibre is in your bowl?', ['8 g', '4 g', '16 g', '50 g'], 'B',
    '50 g is half of 100 g, so the bowl has half of the 8 g: 4 g.', null, { visual: 'portion', asset: 'carton', data: 'Pack size: 400 g | Serving: 50 g', tip: 'Weigh your usual bowl once. It is often different from the serving on the pack.' }],
  [1, C.digestion, 'A made-up label shows “Fibre 6 g” in the “per 100 g” column and “Fibre 3 g” in the “per serving” column. How big is a serving?', ['25 g', '100 g', '50 g', '200 g'], 'C',
    'The serving has half the fibre of 100 g, so the serving is half of 100 g: 50 g.', null, {}],
  [1, C.sleep, 'A made-up drink’s label says “Caffeine 20 mg per 100 ml”. The bottle holds 300 ml. How much caffeine is in the whole bottle?', ['60 mg', '20 mg', '300 mg', '6 mg'], 'A',
    'There are three lots of 100 ml in the bottle, and three times 20 mg is 60 mg.', 'The large figure on the front of a pack and the figure on the back may describe different amounts.', { asset: 'bottle', visual: 'portion', data: 'Pack size: 300 ml | Serving: 100 ml' }],
  [1, C.sleep, 'A made-up bar is called “Morning Energy Boost”. On a food label, what does “Energy” measure?', ['How awake you will feel', 'The kilojoules and kilocalories in the food', 'How fast you can run', 'The amount of caffeine'], 'B',
    'On the nutrition panel, energy is a measurement in kJ and kcal. It does not describe how alert someone will feel.', null, { visual: 'claim', asset: 'bar', data: 'On the front: Morning Energy Boost', tip: 'When a name promises a feeling, turn the pack over and see what is actually measured.' }],
  [1, C.labels, 'Two dates can appear on food. Which one is about safety rather than quality?', ['Best before', 'Display until', 'Use by', 'Packed on'], 'C',
    '“Use by” is about safety. “Best before” is about quality, such as taste and texture.', 'Some fresh fruit and vegetables are sold without a date at all.', { visual: 'turn_pack', asset: 'carton', data: 'On the back: Two dates can be printed here', tip: 'Check for a “use by” date first when you are choosing chilled food.' }],
  [1, C.labels, 'On a made-up label, the word “milk” is in bold in the ingredients list. Why?', ['It is the cheapest ingredient', 'It is there by mistake', 'It is the main ingredient', 'It is an allergen that must stand out'], 'D',
    'Allergens have to be emphasised in the ingredients list, and bold type is a common way to do it.', 'There are 14 allergens that must be emphasised on prepacked food in the UK.', { visual: 'spot_ingredient', asset: 'carton' }],
  [1, C.processing, 'A made-up leaflet says “Studies show our crisps are best” but names no study. What should you ask for?', ['A bigger leaflet', 'The study itself, so it can be checked', 'A free sample', 'A different flavour'], 'B',
    'A claim you can check is stronger than a claim you cannot. Ask which study, who ran it and where it was published.', null, { visual: 'claim', asset: 'pack', data: 'On the leaflet: Studies show our crisps are best', tip: 'If a claim mentions research, look for a source you could actually find.' }],
  [1, C.processing, 'A made-up tin of chickpeas lists: chickpeas, water. What does this list tell you?', ['The tin holds two ingredients', 'The chickpeas were never cooked', 'The water has been removed', 'The tin is out of date'], 'A',
    'The ingredients list shows what went in: chickpeas and water. It does not describe every step used to make the product.', null, { asset: 'tin' }],

  [2, C.everyday, 'A made-up biscuit label reads: wheat flour, sugar, palm oil, raisins (8%). Which statement must be true?', ['There are more raisins than sugar', 'There are equal amounts of everything', 'There is at least as much flour as sugar', 'There is no palm oil'], 'C',
    'The list runs from heaviest to lightest, so flour weighs at least as much as sugar. Raisins come last at 8%.', null, { visual: 'spot_ingredient', asset: 'pack', tip: 'Find the ingredient on the front of the pack, then see how far down the list it comes.' }],
  [2, C.everyday, 'Made-up Juice A is 250 ml for £1. Made-up Juice B is 1 litre for £3. Which is cheaper for the same amount?', ['Juice B', 'Juice A', 'They are the same', 'You cannot tell'], 'A',
    'Four small bottles make one litre and would cost £4. One litre of Juice B costs £3.', 'Shelf labels often show a unit price, such as the price per litre, to make this easier.', { visual: 'compare_products', asset: 'bottle', data: 'Juice A: 250 ml for £1 | Juice B: 1 litre for £3', tip: 'Look for the small unit price on the shelf edge.' }],
  [2, C.additives, 'A made-up label lists “acidity regulator (E330)” and another lists “acidity regulator (citric acid)”. What is going on?', ['The second has no additive', 'They are two names for the same additive', 'E330 is a brand', 'One of them is a mistake'], 'B',
    'E330 is the number given to citric acid. Labels may show either the name or the number.', 'An E number shows that an additive has been assessed for use in food.', { visual: 'compare_products', asset: 'tin', data: 'Label one: Acidity regulator (E330) | Label two: Acidity regulator (citric acid)' }],
  [2, C.additives, 'A made-up bread lists “preservative (calcium propionate)”. Based on the label alone, what do you know?', ['How much was added', 'That it is the main ingredient', 'That the bread is stale', 'Its job and its name'], 'D',
    'The label gives the job, preservative, and the name. It does not say how much was used.', null, { asset: 'pack', visual: 'turn_pack', data: 'Ingredients: Wheat flour, water, yeast, salt, preservative (calcium propionate)' }],
  [2, C.effects, 'In a made-up survey, people who ate breakfast also owned more bicycles. What is the fairest conclusion?', ['Breakfast makes people buy bicycles', 'The two go together, but one may not cause the other', 'Bicycles cause hunger', 'The survey is a fake'], 'B',
    'Two things can rise together without one causing the other. Something else may explain both.', null, { visual: 'claim', data: 'The headline: Breakfast eaters own more bicycles!', tip: 'When a headline links two things, ask what else could explain it.' }],
  [2, C.effects, 'A made-up trial gives one group a new snack and another group their usual snack. Why have the second group?', ['To fill the room', 'To use up spare snacks', 'To have something fair to compare with', 'To make the trial longer'], 'C',
    'Without a comparison group you cannot tell whether a change came from the snack or would have happened anyway.', 'A comparison like this is often called a control group.', {}],
  [2, C.daily, 'A made-up ready meal has 2 g of salt. The reference intake for an adult is 6 g a day. What fraction is that?', ['One third', 'One half', 'One quarter', 'One sixth'], 'A',
    '2 g out of 6 g is one third, or about 33%.', null, { visual: 'turn_pack', asset: 'carton', data: 'Whole meal: | Salt: 2 g', tip: 'Turn a salt figure into a fraction of 6 g to see it in context.' }],
  [2, C.daily, 'A made-up label gives a reference intake “for an average adult (8400 kJ / 2000 kcal)”. What is it best used as?', ['A strict personal target', 'A rule for children', 'A limit for one meal', 'A general guide for comparing foods'], 'D',
    'It is one standard figure so that labels can be compared. People’s own needs differ.', null, {}],
  [2, C.fats, 'A made-up dressing has 9 g of fat in a 15 g spoonful. About how much of the spoonful is fat?', ['About a tenth', 'More than half', 'Exactly a quarter', 'None of it'], 'B',
    '9 g out of 15 g is 60%, which is more than half.', null, { visual: 'portion', asset: 'bottle', data: 'Pack size: 150 g | Serving: 15 g', tip: 'With dressings and spreads, think about how many spoonfuls you really use.' }],
  [2, C.fats, 'A made-up crisp packet says “30% less fat”. What do you need to know before it means anything?', ['The flavour', 'The shape of the crisps', '30% less than what', 'The colour of the bag'], 'C',
    '“Less” is a comparison, so you need to know what it is being compared with. The actual figure per 100 g is on the back.', 'The product being compared should be stated on the pack.', { visual: 'claim', asset: 'pack', data: 'On the front: 30% less fat', tip: '“Less” or “reduced” does not mean “low”. Check the figure per 100 g.' }],
  [2, C.protein, 'Made-up Bar A: 10 g protein in a 50 g bar. Made-up Bar B: 12 g protein in an 80 g bar. Which has more protein per 100 g?', ['Bar A', 'Bar B', 'They are equal', 'Neither has any'], 'A',
    'Bar A works out at 20 g per 100 g. Bar B works out at 15 g per 100 g.', null, { visual: 'compare_products', asset: 'bar', data: 'Bar A: 10 g protein in a 50 g bar | Bar B: 12 g protein in an 80 g bar' }],
  [2, C.protein, 'A made-up cereal says “No added sugar”, and its label shows “of which sugars 14 g per 100 g”. How can both be true?', ['The label must be wrong', 'The 14 g is salt', 'Sugars do not count in cereal', 'Ingredients such as dried fruit contain sugars of their own'], 'D',
    '“No added sugar” is about what was added. Ingredients such as dried fruit naturally contain sugars, and those are counted in the total.', null, { visual: 'turn_pack', asset: 'carton', data: 'Front: No added sugar | Per 100 g: | of which sugars: 14 g', tip: 'Use the “of which sugars” line to compare cereals, whatever the front says.' }],
  [2, C.digestion, 'A made-up loaf has 7 g of fibre per 100 g. Each slice weighs 40 g. How much fibre is in two slices?', ['7 g', '5.6 g', '2.8 g', '14 g'], 'B',
    'Two slices weigh 80 g. 80% of 7 g is 5.6 g.', null, { visual: 'portion', asset: 'pack', data: 'Pack size: 800 g | Serving: 40 g' }],
  [2, C.digestion, 'A made-up snack claims to be “high in fibre”. Where would you check the figure?', ['The front picture', 'The barcode', 'The nutrition panel on the back', 'The recycling logo'], 'C',
    'The nutrition panel gives the number of grams per 100 g, so you can judge the claim and compare it.', 'In the UK, “high fibre” may be used only when a food meets a set minimum amount.', { visual: 'claim', asset: 'pack', data: 'On the front: High in fibre', tip: 'Match the words on the front with a number on the back.' }],
  [2, C.sleep, 'A made-up tea says “Relaxing evening blend”. Which part of that is a measured fact about the contents?', ['None of it', '“Relaxing”', '“Evening”', 'All of it'], 'A',
    'The words describe a mood and a time of day. To learn what is inside, read the ingredients list.', null, { visual: 'claim', asset: 'carton', data: 'On the front: Relaxing evening blend' }],
  [2, C.sleep, 'A made-up energy bar has 900 kJ. A made-up banana snack has 450 kJ. How do they compare?', ['The banana snack has twice as much energy', 'They have the same energy', 'You need the colour to know', 'The bar has twice as much energy'], 'D',
    'Energy in food is measured in kilojoules. 900 kJ is twice 450 kJ.', null, { visual: 'compare_products', asset: 'bar', data: 'Energy bar: 900 kJ | Banana snack: 450 kJ', tip: 'Compare kJ with kJ or kcal with kcal. Do not mix the two columns.' }],
  [2, C.labels, 'A made-up pizza shows figures “per ½ pizza”. You eat the whole pizza. What should you do with the figures?', ['Leave them as they are', 'Double them', 'Halve them', 'Ignore them'], 'B',
    'The whole pizza is two halves, so every figure needs doubling.', null, { visual: 'portion', asset: 'pack', data: 'Pack size: 2 halves | Serving: 1 half', tip: 'Check what the pack counts as one portion before you read anything else.' }],
  [2, C.labels, 'A made-up “strawberry flavour” dessert lists no strawberries. Is that possible?', ['No, strawberries must be listed first', 'No, it must be a printing error', 'Yes, a flavouring can give the taste', 'Yes, strawberries never need listing'], 'C',
    '“Strawberry flavour” describes the taste. The ingredients list tells you whether there are strawberries in it.', 'The words “strawberry” and “strawberry flavour” on a pack do not mean the same thing.', { visual: 'spot_ingredient', asset: 'jar', tip: 'See the word “flavour” on the front? Look for the real ingredient in the list.' }],
  [2, C.processing, 'A made-up magazine article about a study was paid for by the company selling the food. What is the sensible response?', ['Note who paid, then look at how the study was done', 'Believe every word', 'Throw the magazine away', 'Assume the food is harmful'], 'A',
    'Funding is worth knowing about, but it does not settle the matter by itself. How the study was done still counts.', 'Research papers usually include a statement about funding.', { visual: 'claim', data: 'The headline: New study backs our snack' }],
  [2, C.processing, 'Made-up Peas A are frozen with nothing added. Made-up Peas B are tinned in water with salt. What does the label comparison show?', ['Peas A have more ingredients', 'Peas B are not peas', 'Both lists are identical', 'Peas B list salt and Peas A do not'], 'D',
    'Both have been processed, in different ways. The lists show that only Peas B have salt added.', null, { visual: 'compare_products', asset: 'tin', data: 'Peas A: Peas | Peas B: Peas, water, salt', tip: 'Compare the full ingredients lists of two versions of the same food.' }],

  [3, C.everyday, 'A made-up “nut crunch” bar lists: dates, oats, nuts (6%). Which is true?', ['Nuts are the main ingredient', 'The bar is more oats and dates than nuts', 'There are no dates', 'The bar is 60% nuts'], 'B', 'Nuts come last in the list at 6%. Dates and oats both weigh more.', null, { asset: 'bar', visual: 'spot_ingredient' }],
  [3, C.additives, 'A made-up label lists “thickener (guar gum)”. Which choice would the label not tell you?', ['The exact amount used', 'The additive’s name', 'The additive’s job', 'That a thickener is present'], 'A', 'The label gives the job and the name. It does not give the amount.', null, { asset: 'jar' }],
  [3, C.effects, 'A made-up headline says a snack “doubles” a tiny chance, from 1 in 1,000 to 2 in 1,000. What is the actual increase?', ['Half', 'Double everything', '1 in 1,000', '200 in 1,000'], 'C', 'It doubled, but the actual increase is one extra in every thousand. Both ways of saying it are true, and they feel very different.', null, { visual: 'claim', data: 'The headline: Snack DOUBLES the chance!' }],
  [3, C.daily, 'A made-up meal provides 35% of a reference intake and a made-up dessert provides 20%. How much have they used together?', ['15%', '35%', '70%', '55%'], 'D', '35% and 20% make 55%.', null, {}],
  [3, C.fats, 'Fat provides 9 kcal per gram. A made-up portion has 10 g of fat. How many kilocalories come from fat?', ['19', '90', '9', '900'], 'B', 'Ten grams at 9 kcal each is 90 kcal.', null, { visual: 'portion', asset: 'pack', data: 'Pack size: 30 g | Serving: 10 g' }],
  [3, C.protein, 'A made-up shake says “20 g protein when made with milk”. What should you check?', ['The price of cows', 'The shape of the shaker', 'How much of it comes from the milk', 'The colour of the powder'], 'C', 'Figures “as prepared” include whatever you add, so part of the protein may come from the milk.', null, { asset: 'carton', visual: 'turn_pack', data: 'Front: 20 g protein | Small print: when made with milk' }],
  [3, C.digestion, 'A made-up survey about bread asked only bakers. Why might its result not apply to everyone?', ['Bakers may not be typical of everyone', 'Bread is not food', 'Surveys are always wrong', 'Bakers cannot count'], 'A', 'If only one kind of person was asked, the result may not fit everybody else.', null, {}],
  [3, C.sleep, 'A made-up can holds 500 ml and says “2 servings”. The label gives 40 mg of caffeine per serving. How much is in the can?', ['20 mg', '40 mg', '500 mg', '80 mg'], 'D', 'Two servings of 40 mg make 80 mg.', null, { visual: 'portion', asset: 'tin', data: 'Pack size: 500 ml | Serving: 250 ml' }],
  [3, C.labels, 'A made-up pack says “Made in Britain” beside a flag. What does that alone not tell you?', ['That a flag is printed', 'Where every ingredient was grown', 'That it was made in Britain', 'That there is a pack'], 'B', 'Where something was made and where its ingredients came from can be different. Look for an origin statement.', null, { visual: 'turn_pack', asset: 'pack', data: 'On the front: Made in Britain' }],
  [3, C.processing, 'Two made-up studies disagree. What is the best next step?', ['Pick the one you like', 'Ignore both', 'Look at all the good studies together', 'Average the page numbers'], 'C', 'Looking at the whole body of good evidence is more reliable than choosing one result.', null, {}],
];

const header = ['Question ID', 'Level', 'Category', 'Question', 'A', 'B', 'C', 'D', 'Key', 'Correct answer', 'Let’s Unbox It', 'Did you know?', 'Evidence type', 'Source URL', 'Supporting URL', 'Source check', 'Lee', 'Trisha', 'Status', 'Review notes', 'batch_id', 'visual_type', 'asset_key', 'shopping_tip', 'visual_data'];
const two = (value) => String(value).padStart(2, '0');

export function demoSheet() {
  const counts = {};
  return [header, ...questions.map(([level, category, question, options, key, explanation, fact, extra]) => {
    counts[level] = (counts[level] || 0) + 1;
    return [
      `UBT-L${two(level)}-Q9${two(counts[level])}`, String(level), category, question, ...options, key, options['ABCD'.indexOf(key)], explanation, fact || '', 'Fictional example', LABELS, FSA, 'Example',
      'Approved', 'Approved', 'Approved', '', `L${two(level)}-B01`, extra.visual || '', extra.asset || '', extra.tip || '', extra.data || '',
    ];
  })];
}
