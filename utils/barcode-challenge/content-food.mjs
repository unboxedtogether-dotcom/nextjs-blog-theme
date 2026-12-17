import { CAMPAIGN } from './campaign.mjs';
// Additives, food origins, labels, swaps, recipes, preparation and FAQs.
// Factual, balanced and non-alarming: approved additives have passed safety
// assessment at the levels permitted; research questions are labelled as such.

export const additiveReasons = ['Shelf life', 'Preservation', 'Colour', 'Texture', 'Stability', 'Sweetness', 'Flavour', 'Consistency', 'Convenience'];

const fields = [
  ['what', 'What is it?'],
  ['why', 'Why is it added?'],
  ['names', 'Common names and E numbers'],
  ['foods', 'Where you will find it'],
  ['safety', 'Established uses and safety'],
  ['tolerance', 'Digestion and individual tolerance'],
  ['research', 'Gut microbiome and gut barrier research'],
  ['absorption', 'Effects on nutrient absorption'],
  ['aware', 'Who may want to be particularly aware'],
  ['alternatives', 'Practical alternatives'],
];
export const additiveFields = fields;

export const additiveCategories = [
  {
    id: 'emulsifiers', title: 'Emulsifiers', evidence: 'emerging',
    what: 'Substances that help oil and water mix and stay mixed.',
    why: 'Smooth texture, stop separation, improve shelf life and give a consistent product.',
    names: 'Lecithins (E322), mono- and diglycerides of fatty acids (E471), polysorbate 80 (E433), carboxymethylcellulose (E466), carrageenan (E407).',
    foods: 'Ice cream, margarine and spreads, sliced bread, cakes, chocolate, sauces, dressings, plant-based drinks and desserts.',
    safety: 'Each approved emulsifier has been safety assessed in the UK and EU, and EFSA has re-evaluated many of them. They are permitted at specified levels.',
    tolerance: 'Most people notice no effect. Some people report digestive symptoms with particular products; this is individual and hard to attribute to one ingredient.',
    research: 'In mice, carboxymethylcellulose and polysorbate 80 thinned the protective mucus layer, changed gut bacteria and promoted low-grade inflammation (Chassaing et al., 2015). A small, well-controlled human feeding study found carboxymethylcellulose altered the gut microbiota and metabolites and, in some participants, allowed bacteria closer to the gut lining (Chassaing et al., 2022). Large observational studies have reported associations between higher emulsifier intake and some health outcomes, but these cannot show cause and effect.',
    absorption: 'Changes to gut bacteria do not by themselves show that nutrient absorption is reduced. There is no established evidence that emulsifiers at permitted levels reduce nutrient absorption in people.',
    aware: 'People with inflammatory bowel disease may wish to discuss emulsifiers with their gastroenterology team, as dietary trials are under way.',
    alternatives: 'Cook from simple ingredients; choose breads, sauces and desserts with shorter ingredient lists; make dressings with olive oil and vinegar.',
    refs: ['chassaing2015', 'chassaing2022', 'efsaAdditives'],
  },
  {
    id: 'sweeteners', title: 'Artificial sweeteners', evidence: 'emerging',
    what: 'Intense sweeteners that provide sweetness with few or no calories.',
    why: 'Sweetness without sugar; used in "diet", "zero" and "no added sugar" products.',
    names: 'Acesulfame K (E950), aspartame (E951), cyclamate (E952), saccharin (E954), sucralose (E955), steviol glycosides (E960). Polyols such as sorbitol (E420) and xylitol (E967) are bulk sweeteners.',
    foods: 'Diet soft drinks, squashes, flavoured yoghurts, chewing gum, sugar-free sweets, some protein products.',
    safety: 'All approved sweeteners have an acceptable daily intake (ADI). Products containing aspartame must state that they contain a source of phenylalanine.',
    tolerance: 'Polyols can have a laxative effect in larger amounts — packs must warn that "excessive consumption may produce laxative effects".',
    research: 'Some human and animal studies suggest certain sweeteners can change the gut microbiota and individual glucose responses, but results are mixed. In 2023 the WHO advised against using non-sugar sweeteners for weight control, based on low-certainty evidence.',
    absorption: 'No established effect on nutrient absorption at permitted levels.',
    aware: 'People with phenylketonuria (PKU) must avoid aspartame. People with IBS may react to polyols.',
    alternatives: 'Water, plain milk, tea or sparkling water with fruit; plain yoghurt with fresh fruit; gradually reducing how sweet you like things.',
    refs: ['fsaAdditives', 'efsaAdditives'],
  },
  {
    id: 'preservatives', title: 'Preservatives', evidence: 'established',
    what: 'Substances that slow the growth of bacteria, yeasts and moulds.',
    why: 'Food safety and longer shelf life.',
    names: 'Sorbates (E200–E203), benzoates (E210–E213), sulphites (E220–E228), nitrites and nitrates (E249–E252), propionates (E280–E283).',
    foods: 'Soft drinks, wine, dried fruit, cured and processed meats, bread and baked goods, cheese.',
    safety: 'Approved with ADIs. Preservatives prevent food poisoning — nitrites, for example, control Clostridium botulinum in cured meats.',
    tolerance: 'Sulphites can trigger symptoms in some people with asthma and must be declared as an allergen above 10 mg/kg. Benzoates may affect some sensitive individuals.',
    research: 'Processed meat is classed by the WHO’s cancer agency as carcinogenic, and nitrites are thought to contribute through the formation of N-nitroso compounds; UK guidance is to eat no more than 70 g of red and processed meat a day on average.',
    absorption: 'Sulphites can destroy thiamin (vitamin B1) in foods that contain them; this is why sulphites are not permitted in foods that are important thiamin sources.',
    aware: 'People with asthma or a sulphite sensitivity.',
    alternatives: 'Fresh meat instead of processed meat; freezing food to keep it longer; dried fruit without sulphites (usually darker in colour).',
    refs: ['fsaAdditives', 'meat', 'allergy'],
  },
  {
    id: 'colours', title: 'Artificial colours', evidence: 'established',
    what: 'Colours added to make food look brighter or more consistent. Some are synthetic, others come from natural sources.',
    why: 'Appearance, replacing colour lost in processing, consistency between batches.',
    names: 'Synthetic: sunset yellow (E110), quinoline yellow (E104), carmoisine (E122), allura red (E129), tartrazine (E102), ponceau 4R (E124). From natural sources: curcumin (E100), paprika extract (E160c), beetroot red (E162).',
    foods: 'Sweets, soft drinks, cakes and icing, some sauces and desserts.',
    safety: 'Approved with ADIs. Following a 2007 University of Southampton study, foods containing any of the six synthetic colours listed above must carry the warning "may have an adverse effect on activity and attention in children".',
    tolerance: 'Some children may be more sensitive; effects in the study were small and varied between children.',
    research: 'Little established evidence of gut effects at permitted levels; research is limited.',
    absorption: 'No established effect.',
    aware: 'Parents of children who seem sensitive, including some families of children with ADHD.',
    alternatives: 'Fruit, plain popcorn, homemade bakes coloured with fruit or spices.',
    refs: ['fsaAdditives'],
  },
  {
    id: 'thickeners', title: 'Thickeners and gums', evidence: 'emerging',
    what: 'Usually carbohydrates (often a type of fibre) that thicken or gel food.',
    why: 'Texture, thickness and a creamy mouthfeel, especially in reduced-fat products.',
    names: 'Xanthan gum (E415), guar gum (E412), locust bean gum (E410), carrageenan (E407), pectin (E440), modified starches (E1404–E1452).',
    foods: 'Sauces, soups, dressings, dairy and plant-based desserts, gluten-free baking, ice cream.',
    safety: 'Approved and assessed by EFSA. Many are fermentable fibres.',
    tolerance: 'Fermentable gums can cause wind or bloating in some people, particularly those with IBS.',
    research: 'Gums are fermented by gut bacteria, and some may act like prebiotic fibres. Carrageenan has been studied for possible effects on gut inflammation, largely in animal and cell studies; human evidence is limited.',
    absorption: 'Large amounts of some soluble fibres can slightly slow the absorption of sugars and some nutrients; at food levels this is not considered a concern.',
    aware: 'People with IBS who notice symptoms with particular products.',
    alternatives: 'Thicken sauces by reducing them, or with a little flour, potato or blended vegetables.',
    refs: ['efsaAdditives'],
  },
  {
    id: 'stabilisers', title: 'Stabilising agents', evidence: 'established',
    what: 'Substances that keep a food’s texture and structure stable — often the same substances as thickeners and emulsifiers.',
    why: 'Stop ingredients separating, crystallising or changing texture over time.',
    names: 'Gums (E410–E418), pectin (E440), celluloses (E460–E469), diphosphates (E450).',
    foods: 'Ice cream, cream, desserts, sauces, plant-based drinks.',
    safety: 'Approved and assessed.',
    tolerance: 'See thickeners and emulsifiers.',
    research: 'See emulsifiers — some celluloses (such as E466) are also emulsifiers and have been studied in the research above.',
    absorption: 'No established effect at permitted levels.',
    aware: 'As for thickeners and emulsifiers.',
    alternatives: 'Fresh cream, plain yoghurt, homemade desserts.',
    refs: ['efsaAdditives'],
  },
  {
    id: 'enhancers', title: 'Flavour enhancers', evidence: 'established',
    what: 'Substances that intensify savoury (umami) or other flavours without adding a distinct flavour of their own.',
    why: 'Stronger savoury flavour, often allowing less of other ingredients.',
    names: 'Monosodium glutamate (MSG, E621), disodium guanylate (E627), disodium inosinate (E631), disodium ribonucleotides (E635). Yeast extract is a food ingredient rich in glutamate.',
    foods: 'Crisps and savoury snacks, instant noodles, stock cubes, ready meals, seasonings.',
    safety: 'MSG is approved; EFSA set a group ADI for glutamates in 2017. Glutamate is also found naturally in tomatoes, cheese and mushrooms.',
    tolerance: 'Some people report symptoms after large amounts, but controlled studies have not consistently confirmed a reaction.',
    research: 'Little established evidence of gut effects at usual intakes.',
    absorption: 'No established effect.',
    aware: 'People who notice they react to particular products.',
    alternatives: 'Tomato purée, mushrooms, aged cheese, herbs and spices for savoury depth.',
    refs: ['efsaAdditives'],
  },
  {
    id: 'phosphates', title: 'Phosphates', evidence: 'emerging',
    what: 'Phosphorus compounds with many technical uses.',
    why: 'Acidity control, raising agents in baking, keeping meat moist, emulsifying salts in processed cheese.',
    names: 'Phosphoric acid (E338), sodium phosphates (E339), potassium phosphates (E340), calcium phosphates (E341), diphosphates (E450), triphosphates (E451), polyphosphates (E452).',
    foods: 'Cola drinks, processed meats, processed cheese, baked goods, some frozen fish and chicken.',
    safety: 'EFSA re-evaluated phosphates in 2019 and set a group ADI. Phosphorus is an essential nutrient.',
    tolerance: 'No common digestive effect.',
    research: 'Phosphate additives are absorbed more readily than phosphorus naturally present in food. High phosphorus intakes are being studied for effects on the heart, kidneys and bones.',
    absorption: 'Very high phosphorus intakes, relative to calcium, may affect calcium balance; this is an area of research.',
    aware: 'People with chronic kidney disease are usually advised by their kidney team to limit phosphate additives.',
    alternatives: 'Fresh meat and fish, natural cheese, water instead of cola.',
    refs: ['efsaAdditives'],
  },
  {
    id: 'acidity', title: 'Acidity regulators', evidence: 'established',
    what: 'Acids, bases and their salts that control how acidic a food is.',
    why: 'Flavour, preservation, setting jams, and stability.',
    names: 'Citric acid (E330), sodium citrates (E331), lactic acid (E270), malic acid (E296), sodium bicarbonate (E500).',
    foods: 'Soft drinks, sweets, jams, sauces, tinned vegetables, baked goods.',
    safety: 'Approved; many occur naturally in fruit and fermented foods.',
    tolerance: 'Acidic drinks and sweets can contribute to tooth enamel erosion when consumed often.',
    research: 'No established gut concerns at permitted levels.',
    absorption: 'Citric acid can improve the absorption of some minerals.',
    aware: 'Anyone concerned about dental erosion from frequent acidic drinks.',
    alternatives: 'Lemon juice or vinegar at home; water between meals.',
    refs: ['fsaAdditives'],
  },
  {
    id: 'anticaking', title: 'Anti-caking agents', evidence: 'established',
    what: 'Fine powders that stop dry foods clumping together.',
    why: 'Keep powders, salt and grated cheese free-flowing.',
    names: 'Silicon dioxide (E551), calcium silicate (E552), magnesium carbonate (E504), cellulose (E460).',
    foods: 'Table salt, powdered soups, spice blends, grated cheese, icing sugar.',
    safety: 'Approved. EFSA has re-evaluated silicon dioxide and identified data gaps, including on very small (nanoscale) particles; regulators continue to review this.',
    tolerance: 'No common effect.',
    research: 'Limited research on gut effects; mostly laboratory and animal studies.',
    absorption: 'No established effect.',
    aware: 'No specific group.',
    alternatives: 'Grate cheese from a block; buy plain salt or herbs.',
    refs: ['efsaAdditives'],
  },
  {
    id: 'antioxidants', title: 'Antioxidants', evidence: 'established',
    what: 'Substances that slow oxidation — the reaction that makes fats go rancid and cut fruit turn brown.',
    why: 'Longer shelf life, protect flavour and colour.',
    names: 'Ascorbic acid (vitamin C, E300), tocopherols (vitamin E, E306–E309), rosemary extract (E392), BHA (E320), BHT (E321).',
    foods: 'Oils and spreads, cured meats, crisps, breakfast cereals, fruit juices.',
    safety: 'Approved with ADIs. Some are vitamins.',
    tolerance: 'No common effect.',
    research: 'BHA has been studied for long-term safety; it remains approved at low levels.',
    absorption: 'Added vitamin C can improve iron absorption.',
    aware: 'No specific group.',
    alternatives: 'Store oils in a cool dark place; freeze bread and cooked foods.',
    refs: ['efsaAdditives'],
  },
];

export const additiveConcepts = [
  { title: 'Acceptable daily intake (ADI)', body: 'The amount of an additive that can be eaten every day over a lifetime without appreciable health risk, usually set with a large safety margin below the highest dose that showed no effect in studies.' },
  { title: 'Hazard is not the same as risk', body: 'A hazard is something that could cause harm. Risk is the chance of harm at the amount you are actually exposed to. Most additive safety questions are about exposure.' },
  { title: 'Exposure across many foods', body: 'The same additive can appear in several foods eaten in a day. Regulators estimate total exposure; people who eat many processed foods have higher exposure.' },
  { title: 'Combinations', body: 'Additives are mostly assessed one at a time. Effects of combinations are an open research question, and there is currently no evidence that typical combinations are harmful.', evidence: 'unanswered' },
  { title: 'Individual sensitivities', body: 'Some people react to particular additives even when most do not. Your own observations are useful — the challenge is a good chance to notice them.' },
  { title: 'The whole food and the whole diet', body: 'An additive is one ingredient. The overall nutritional make-up of the food — sugar, salt, fibre, protein — and your overall dietary pattern usually matter more.' },
  { title: 'The limits of current evidence', body: 'Much gut microbiome research uses animals or cells, and observational studies in people cannot show cause and effect. Results in mice do not always apply to humans.' },
];

export const upf = {
  heading: 'Ultra-processed foods',
  intro: 'Almost all food is processed in some way — washing, freezing, cooking and fermenting are all processing. The question is how much, and what it does to the food.',
  nova: [
    { group: 'NOVA 1', title: 'Unprocessed or minimally processed', examples: 'Fresh, frozen or dried fruit and vegetables, eggs, milk, plain meat and fish, plain oats, rice, pulses.' },
    { group: 'NOVA 2', title: 'Processed culinary ingredients', examples: 'Oils, butter, sugar, salt, flour.' },
    { group: 'NOVA 3', title: 'Processed foods', examples: 'Tinned vegetables and beans, cheese, traditional bread, smoked fish, cured ham.' },
    { group: 'NOVA 4', title: 'Ultra-processed foods', examples: 'Industrial formulations with ingredients not usually used in home cooking — such as emulsifiers, flavourings, modified starches or protein isolates: many soft drinks, packaged snacks, mass-produced breads, reconstituted meat products and ready meals.' },
  ],
  points: [
    { title: 'Food structure', body: 'Processing can break down the natural structure ("matrix") of food, which can make it quicker to eat and digest.' },
    { title: 'Nutrient density', body: 'Many ultra-processed foods are higher in free sugars, salt and saturated fat, and lower in fibre, than less processed foods — but not all.' },
    { title: 'Palatability and eating patterns', body: 'In a tightly controlled inpatient trial, people offered an ultra-processed diet ate about 500 more calories a day than when offered a minimally processed diet matched for nutrients on offer (Hall et al., 2019). It was a small, short study.' },
    { title: 'Limits of NOVA', body: 'NOVA classifies by processing, not nutrition, and people can disagree about which group a food belongs in. Wholemeal supermarket bread, baked beans and some fortified cereals can be NOVA 4 yet still be useful, affordable foods.', evidence: 'emerging' },
  ],
  refs: ['nova', 'hall2019'],
};

export const foodJourney = ['Healthy soil and animal feed', 'Crops and livestock', 'Food production and processing', 'Food on your plate', 'Nutrient availability and absorption', 'Your body'];

export const farmingSections = [
  {
    id: 'soil', title: 'Soil health',
    body: [
      'Soil is a mix of minerals, organic matter, water, air and an enormous number of living organisms — bacteria, fungi, worms and insects.',
      'Plants take up minerals from soil water through their roots. Soil pH, organic matter and soil life all affect how available those minerals are. Fungi that partner with roots (mycorrhizae) help many plants take up phosphorus and other nutrients.',
      'Organic matter helps soil hold water and nutrients; crop rotation, cover crops and reduced tillage can build it up, while erosion and intensive cropping without replenishment can deplete it.',
      'Fertilisers replace nutrients removed by harvests. "Regenerative" farming is a broad term for practices aimed at rebuilding soil health; its definition and outcomes are still being studied.',
      'Soil conditions can influence crop yield and some aspects of composition — selenium content, for example, varies with soil. That does not mean conventionally farmed crops are nutritionally depleted; vegetables from any well-run farm remain valuable foods.',
    ],
    evidence: [{ level: 'established', text: 'Soil pH and organic matter affect nutrient availability to plants.' }, { level: 'emerging', text: 'Long-term effects of regenerative practices on soil carbon and crop nutrient content are being studied.' }],
  },
  {
    id: 'crops', title: 'How crops are grown',
    body: [
      'Variety, climate, ripeness at harvest, storage and transport all influence flavour and some nutrients. Seasonal produce is often harvested riper and travels less far.',
      'Both organic and conventional farms use fertilisers; organic farms are limited to approved natural sources. Pesticides and herbicides protect crops, and residues in UK food are monitored against legal limits.',
      'Organic does not mean pesticide-free — organic farms can use a limited list of approved products — and organic food is not automatically more nutritious. Reviews have found some differences (for example in some plant compounds), but evidence on health outcomes is limited.',
    ],
    evidence: [{ level: 'established', text: 'Pesticide residues in UK food are monitored against maximum residue levels.' }, { level: 'unanswered', text: 'Whether differences between organic and conventional produce lead to health differences.' }],
    refs: ['organicRules'],
  },
  {
    id: 'livestock', title: 'What livestock are fed',
    body: [
      'Grass-fed animals graze pasture and eat conserved grass (hay or silage); grain-fed animals receive more cereals and protein feeds. Pasture-raised and free-range describe access to outdoors; indoor systems house animals inside for some or all of the year.',
      'Feed influences some aspects of food composition. A well-documented example: adding sources of omega-3 (such as flaxseed or fish oil) to hens’ feed raises the omega-3 content of their eggs. Grass-fed beef and milk tend to contain somewhat more omega-3 than grain-fed, although the amounts are small compared with oily fish.',
      'These differences are worth understanding, but they are one part of a food’s overall value alongside welfare, environment, cost and how it is cooked.',
    ],
    evidence: [{ level: 'established', text: 'Hen feed affects egg omega-3 content; grazing affects the fatty acid profile of milk and meat.' }],
  },
  {
    id: 'animal-health', title: 'Animal health and veterinary treatments',
    body: [
      'Good welfare and disease prevention reduce the need for treatment. Animals that are ill are treated with veterinary medicines, including antibiotics, wormers and vaccines.',
      'In the UK, veterinary medicines are authorised by the Veterinary Medicines Directorate. Each treatment has a "withdrawal period" — a minimum time before milk, eggs or meat can enter the food chain — and residues are monitored by a national surveillance programme.',
      'Hormone growth promoters are banned in UK and EU farming, and antibiotics cannot be used to promote growth. Rules differ in some other countries, which matters for imported food.',
      'Responsible antibiotic use matters because overuse in people and animals contributes to antimicrobial resistance. Legally regulated, responsible veterinary treatment is not a hazard to consumers — it is part of good animal care.',
    ],
    refs: ['vmd', 'amr'],
    evidence: [{ level: 'established', text: 'UK withdrawal periods, residue surveillance and the ban on hormone growth promoters.' }],
  },
  {
    id: 'farm-to-plate', title: 'From the farm to the plate',
    body: [
      'Freshness matters for flavour and for some delicate nutrients such as vitamin C and folate, which slowly decline with storage.',
      'Freezing soon after harvest preserves nutrients well — frozen vegetables can be as nutritious as fresh ones that have been stored for several days. Tinning keeps many nutrients and makes beans and tomatoes affordable all year.',
      'Refrigeration slows spoilage. Light, air and warmth speed up losses, so store food cool and covered.',
      'Cooking makes some nutrients more available (for example lycopene in tomatoes, and protein in eggs and beans) and reduces others (vitamin C leaches into cooking water). Steaming, microwaving and using cooking liquid in sauces keep more.',
    ],
    evidence: [{ level: 'established', text: 'Freezing preserves nutrients well; water-soluble vitamins are lost into cooking water.' }],
  },
  {
    id: 'content-vs-absorption', title: 'Nutrient content versus nutrient absorption',
    body: [
      'Two different questions: how much of a nutrient is in a food (influenced by farming, variety, storage and cooking), and how much your body absorbs and uses (influenced by digestion, the rest of the meal and your own health).',
      'A food can be rich in a nutrient that is poorly absorbed (non-haem iron in spinach), and a smaller amount can be well absorbed (haem iron in beef). Both questions matter.',
    ],
  },
];

export const farmerQuestions = [
  { q: 'Where was this food produced?', why: 'Tells you how far it travelled and who grew it.' },
  { q: 'What are your animals fed?', why: 'Feed affects some aspects of meat, milk and eggs.' },
  { q: 'How do you maintain your soil?', why: 'Rotation, cover crops and organic matter keep soil healthy.' },
  { q: 'Are your animals pasture-raised?', why: 'Describes outdoor access and grazing.' },
  { q: 'How do you manage animal health?', why: 'Prevention, welfare and responsible treatment go together.' },
  { q: 'What farming practices do you use?', why: 'Gives the farmer a chance to explain their approach.' },
  { q: 'What treatments are used, and why?', why: 'Ask openly — responsible treatment is part of good care.' },
  { q: 'Is this produce seasonal?', why: 'Seasonal food is often fresher and better value.' },
  { q: 'Where is your meat processed?', why: 'Local abattoirs mean shorter journeys for animals.' },
  { q: 'What ingredients are in your products?', why: 'Especially for sausages, bacon, pies and bakes.' },
  { q: 'Do you have any accreditations?', why: 'Such as organic certification or welfare schemes.' },
  { q: 'Can I learn more about your farm?', why: 'Many farms welcome visits and open days.' },
];

// Fictional educational label. Not a real product.
export const exampleLabel = {
  name: 'Fruity Oat Breakfast Bar (fictional example)',
  ingredients: [
    { name: 'Oats (32%)', why: 'The main ingredient — listed first because there is most of it by weight. The percentage is given because oats are named on the front.' },
    { name: 'Glucose syrup', why: 'A sweetener made from starch. Counts as a free sugar.' },
    { name: 'Sugar', why: 'Added sugar. Seeing several sugars (glucose syrup, sugar, honey) spreads them down the list.' },
    { name: 'Palm oil', why: 'A fat that is solid at room temperature, used for texture. Higher in saturated fat.' },
    { name: 'Dried apple pieces (6%)', why: 'The fruit in the name. Only 6% of the bar.' },
    { name: 'Honey', why: 'Another free sugar.' },
    { name: 'Humectant (glycerol)', why: 'Keeps the bar soft and moist. The function is named, then the additive.' },
    { name: 'Emulsifier (soya lecithins)', why: 'Helps fat and water mix. Soya is an allergen, so it is in bold.' },
    { name: 'Salt', why: 'Flavour. Small amount — near the end of the list.' },
    { name: 'Natural flavouring', why: '"Natural" flavourings come from natural sources but are still processed flavourings, not whole fruit.' },
    { name: 'Antioxidant (tocopherol-rich extract)', why: 'Vitamin E that stops the fat going rancid.' },
  ],
  allergens: 'Contains: oats (gluten), soya. May contain nuts.',
  nutrition: [
    ['Energy', '1,780 kJ / 424 kcal', '297 kcal'],
    ['Fat', '15 g', '10.5 g'],
    ['of which saturates', '6.5 g', '4.6 g'],
    ['Carbohydrate', '62 g', '43 g'],
    ['of which sugars', '27 g', '19 g'],
    ['Fibre', '5 g', '3.5 g'],
    ['Protein', '7 g', '4.9 g'],
    ['Salt', '0.4 g', '0.28 g'],
  ],
  serving: 'Per bar (70 g)',
  claims: ['Made with wholegrain oats', 'Source of fibre', 'No artificial colours'],
};

export const labelTopics = [
  { title: 'Ingredient lists', body: 'Every ingredient is listed in descending order by weight at the time of making. The first few ingredients make up most of the food.' },
  { title: 'E numbers', body: 'An E number shows an additive has been approved for use. The label gives the additive’s function (such as "emulsifier") followed by its name or E number.' },
  { title: 'Allergens', body: 'The 14 major allergens are emphasised in the ingredient list, usually in bold. "May contain" warnings are voluntary.' },
  { title: 'Nutrition tables', body: 'Show energy, fat, saturates, carbohydrate, sugars, protein and salt (fibre is optional). Use the per 100 g column to compare products fairly.' },
  { title: 'Serving sizes', body: 'Set by the manufacturer and often smaller than the amount people actually eat. Check how many servings are in the pack.' },
  { title: 'Traffic lights', body: 'Front-of-pack colours are based on per 100 g: green is low, amber medium and red high. For sugars, high is more than 22.5 g per 100 g; for salt, more than 1.5 g; for saturates, more than 5 g.' },
  { title: 'Added sugars', body: 'The table shows total sugars, including natural sugars in fruit and milk. Check the ingredients for added sugars such as syrups, dextrose, honey and fruit juice concentrate.' },
  { title: 'Salt', body: 'Adults should eat no more than 6 g of salt a day. Bread, cereals and sauces can be surprising sources.' },
  { title: 'Saturated fat', body: 'High is more than 5 g per 100 g. Look at the source: nuts and cheese bring other nutrients too.' },
  { title: 'Fibre and protein', body: '"Source of fibre" means at least 3 g per 100 g; "high fibre" at least 6 g. "Source of protein" and "high protein" depend on the share of energy from protein.' },
  { title: 'Marketing claims', body: 'Words like "natural", "wholesome" or "farmhouse" have little or no legal definition. Claims such as "low fat" and "high fibre" do have legal criteria.' },
  { title: 'Natural and artificial', body: '"Natural flavouring" must come from natural sources, but it is still a flavouring, not the whole food.' },
  { title: 'Organic claims', body: 'Food labelled organic must meet legal organic standards and be certified by an approved control body.' },
  { title: 'Reduced-fat products', body: '"Reduced fat" means at least 30% less fat than the standard version — the fat is sometimes replaced with sugar or thickeners, so check the whole label.' },
  { title: 'Sugar-free products', body: '"Sugar free" means no more than 0.5 g sugars per 100 g, often achieved with sweeteners.' },
  { title: 'High-protein claims', body: 'Means at least 20% of energy comes from protein. A high-protein snack can still be high in sugar or salt.' },
  { title: 'Best before and use by', body: '"Use by" is about safety — do not eat food after this date. "Best before" is about quality — food is usually safe after it, if stored properly.' },
];

export const swapCategories = [
  { category: 'Breakfast cereals', why: 'Some cereals are high in added sugar and low in fibre.', ingredients: 'Sugars and syrups near the top; fibre per 100 g.', swap: 'Plain porridge oats with fruit, or plain wholegrain cereal with milk.', how: 'Simmer 40 g oats with 250 ml milk or water for 4–5 minutes, stirring.', budget: 'Supermarket own-brand porridge oats are one of the cheapest breakfasts there is.', nutrition: 'Oats provide soluble fibre and slow-release energy. Not every cereal is high in sugar — compare per 100 g.' },
  { category: 'Breads', why: 'Many mass-produced loaves have long ingredient lists.', ingredients: 'Emulsifiers, preservatives, added sugar.', swap: 'Traditional sourdough (flour, water, salt, starter), a local bakery loaf, or wholemeal bread with a short list.', how: 'Slice and freeze a good loaf; toast from frozen.', budget: 'Wholemeal supermarket bread is still a good-value source of fibre if bakery bread is out of budget.', nutrition: 'Wholemeal and wholegrain breads provide more fibre than white.' },
  { category: 'Cooking sauces', why: 'Jars can be high in salt and sugar.', ingredients: 'Sugar, salt, modified starch, flavourings.', swap: 'Tinned chopped tomatoes with onion, garlic and herbs.', how: 'Soften onion and garlic in olive oil, add a tin of tomatoes, simmer 15 minutes. Batch and freeze.', budget: 'A tin of tomatoes costs less than most jars of sauce.', nutrition: 'Cooked tomatoes provide lycopene; the oil helps absorb it.' },
  { category: 'Ready meals', why: 'Convenient, but often higher in salt and lower in vegetables.', ingredients: 'Salt per 100 g, vegetable content, additives.', swap: 'Batch-cooked homemade meals portioned and frozen.', how: 'See the Two-Hour Sunday Food Preparation Guide.', budget: 'Batch cooking usually costs less per portion.', nutrition: 'Some ready meals are reasonable — compare labels.' },
  { category: 'Snacks', why: 'Crisps, bars and biscuits are easy to overeat.', ingredients: 'Sugars, salt, saturated fat, flavour enhancers.', swap: 'Fruit, a handful of nuts, plain popcorn, cheese and oatcakes, yoghurt.', how: 'Pop plain kernels in a covered pan with a little oil.', budget: 'Bananas, apples and plain popcorn are inexpensive.', nutrition: 'Nuts provide unsaturated fat, protein and fibre.' },
  { category: 'Drinks', why: 'Sugary drinks are the largest single source of free sugars for many people.', ingredients: 'Sugar, sweeteners, acids, colours, caffeine.', swap: 'Water, sparkling water with fruit, plain milk, tea or coffee.', how: 'Add sliced lemon, cucumber or mint to a jug of water.', budget: 'Tap water is free.', nutrition: 'Fruit juice counts as free sugar — limit to 150 ml a day.' },
  { category: 'Desserts', why: 'Many are high in sugar and saturated fat.', ingredients: 'Sugars, fats, emulsifiers, thickeners.', swap: 'Plain yoghurt with fruit, baked apples, stewed fruit with oats.', how: 'Bake halved apples with cinnamon at 180°C for 20–25 minutes.', budget: 'Frozen berries are cheaper than fresh and keep for months.', nutrition: 'Fruit adds fibre and vitamins.' },
  { category: 'Processed meats', why: 'UK guidance advises limiting processed meat.', ingredients: 'Nitrites (E249–E252), salt, phosphates.', swap: 'Fresh chicken, roast meat sliced at home, eggs, beans.', how: 'Roast a chicken on Sunday and use it in lunches.', budget: 'Whole chickens and chicken thighs are good value.', nutrition: 'Fresh meat provides protein, iron and zinc without curing salts.' },
  { category: 'Cooking oils', why: 'Understanding what oils are made of helps you choose.', ingredients: 'Type of oil; "vegetable oil" blends.', swap: 'Extra virgin olive oil for everyday cooking.', how: 'Use moderate heat; do not let oil smoke.', budget: 'Compare the price per litre of own-brand olive oils.', nutrition: 'See the Oils section.' },
  { category: 'Salad dressings', why: 'Bottled dressings can contain sugar, salt and thickeners.', ingredients: 'Sugar, modified starch, gums.', swap: 'Three parts olive oil to one part vinegar or lemon, with a pinch of salt and mustard.', how: 'Shake in a jam jar. Keeps a week in the fridge.', budget: 'Cheaper per portion than most bottles.', nutrition: 'Oil helps absorb fat-soluble vitamins from the salad.' },
  { category: 'Takeaway alternatives', why: 'Takeaways are often high in salt and fat and cost more.', ingredients: 'Portion size, salt, cooking oils.', swap: 'Homemade curry, stir-fry, burgers or pizza on a simple base.', how: 'See the coconut chicken curry recipe below.', budget: 'A homemade curry for four usually costs less than one takeaway.', nutrition: 'You control the salt, oil and vegetables.' },
];

export const recipes = [
  {
    id: 'eggs-in-butter',
    meal: 'Breakfast',
    title: 'Two eggs in butter',
    tags: ['breakfast', 'quick', 'budget', 'vegetarian'],
    prep: '2 minutes', cook: '4 minutes', serves: '1',
    ingredients: ['2 eggs', 'A little butter (about 1 teaspoon)', 'Salt and pepper', 'Optional: grated local cheese'],
    steps: [
      'Warm a small frying pan over a medium-low heat and add the butter.',
      'To fry: crack the eggs into the pan and cook gently for 3–4 minutes until the whites are fully set. To scramble: beat the eggs, pour into the pan and stir slowly until just set.',
      'Season with a pinch of salt and pepper, and add a little grated cheese if you like.',
    ],
    additions: 'Add cherry tomatoes, spinach or mushrooms to the pan, serve with a slice of sourdough, or have fruit on the side.',
    nutrition: 'Eggs provide complete protein, vitamin B12, vitamin D and choline. The butter adds flavour and fat that helps absorb fat-soluble vitamins — a little is plenty.',
    allergens: 'Eggs, milk (butter, cheese).',
    safety: 'Cook until whites are set. British Lion eggs are considered safe runny for most people; vulnerable groups should follow NHS advice.',
    alternatives: 'Dairy-free: use olive oil. No eggs: try beans on toast or scrambled tofu.',
  },
  {
    id: 'beans-on-sourdough',
    meal: 'Lunch',
    title: 'Beans on local sourdough',
    tags: ['lunch', 'quick', 'budget', 'vegetarian', 'family'],
    prep: '2 minutes', cook: '8 minutes', serves: '2',
    ingredients: ['1 tin of beans (cannellini, haricot or butter beans), drained', '1 tin of chopped tomatoes', '2 slices of local sourdough bread', 'Optional: a little olive oil, garlic, paprika or herbs'],
    steps: [
      'Put the beans and chopped tomatoes in a saucepan. Add garlic, paprika or herbs if you like.',
      'Simmer for 6–8 minutes, stirring, until thick. Season to taste.',
      'Toast the sourdough and spoon the beans on top.',
    ],
    additions: 'Stir in spinach at the end, or top with grated cheese or a fried egg.',
    nutrition: 'A simple homemade alternative to a processed convenience meal. Beans provide protein and fibre; tomatoes provide vitamin C, which helps you absorb the iron in the beans.',
    allergens: 'Gluten (bread). Check the bread label.',
    sourdough: 'When buying sourdough, check the ingredient list. A traditional simple sourdough may contain just flour, water, salt and a sourdough starter. Some loaves labelled "sourdough" also contain yeast and other additives.',
    alternatives: 'Gluten-free: serve on a baked potato or rice.',
  },
  {
    id: 'coconut-chicken-curry',
    meal: 'Dinner',
    title: 'Homemade coconut chicken curry',
    tags: ['dinner', 'family', 'batch'],
    prep: '10 minutes', cook: '25 minutes', serves: '4',
    ingredients: ['4 chicken thighs or 2 breasts (about 500 g), diced', '1 onion, chopped', '1–2 tablespoons mild curry powder', '1 tin (400 ml) coconut milk', '1 tablespoon olive oil', 'Rice (about 75 g uncooked per person)', 'Green vegetables such as spinach, peas, green beans or broccoli'],
    steps: [
      'Wash your hands after handling raw chicken, and use a separate chopping board. Do not wash raw chicken — it spreads bacteria.',
      'Heat the oil in a large pan over a medium heat. Add the onion and cook gently for 5–8 minutes until soft.',
      'Stir in the curry powder and cook for 1 minute.',
      'Add the chicken and stir until it is coated and no longer pink on the outside.',
      'Pour in the coconut milk, bring to a gentle simmer and cook for 15–20 minutes, stirring occasionally.',
      'Meanwhile, cook the rice following the packet instructions, and steam or boil the greens (or stir spinach or peas into the curry for the last few minutes).',
      'Check the chicken is cooked: it should be steaming hot all the way through, with no pink meat, and the juices should run clear.',
    ],
    additions: 'Add chickpeas or lentils to stretch it further, or a squeeze of lime to finish.',
    nutrition: 'Chicken provides protein, rice provides energy, and the greens add fibre, vitamins and minerals. Coconut milk is high in saturated fat, so a "light" version or half a tin works too.',
    allergens: 'Check curry powder labels (some contain mustard or celery).',
    safety: 'Cool leftover curry and rice quickly, refrigerate within 1–2 hours, and eat rice within 24 hours. Reheat until steaming hot throughout, and only reheat once.',
    alternatives: 'Vegetarian: use chickpeas and sweet potato. Dairy-free as written.',
  },
];

export const recipeFilters = [
  ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['budget', 'Budget-friendly'], ['vegetarian', 'Vegetarian'],
  ['quick', 'Quick meals'], ['family', 'Family meals'], ['batch', 'Batch cooking'], ['seasonal', 'Seasonal meals'],
];

export const sundayPrep = [
  { time: '0–15 min', title: 'Plan a few simple meals', body: 'Choose three or four meals for the week, using the plate idea: protein, fuel and colour. Plan to cook double of one of them.' },
  { time: '15–30 min', title: 'Make a shopping list', body: 'Check what you already have first. Group the list by where you shop — farm shop, market, supermarket.' },
  { time: '30–60 min', title: 'Wash and prepare vegetables', body: 'Wash, peel and chop vegetables for the next two or three days. Store in covered containers in the fridge.' },
  { time: '60–80 min', title: 'Prepare protein', body: 'Roast a chicken or a tray of chicken thighs, hard-boil some eggs, or cook a pot of lentils.' },
  { time: '80–100 min', title: 'Make a simple sauce', body: 'A big pan of tomato sauce becomes pasta sauce, a base for chilli or curry, or soup.' },
  { time: '100–120 min', title: 'Portion, label and freeze', body: 'Portion meals for busy days into labelled, dated containers. Freeze anything you will not eat within two days.' },
];

export const storageRules = [
  'Keep your fridge at 5°C or below.',
  'Cool leftovers as quickly as possible — spread them out in a shallow container — and put them in the fridge or freezer within 1–2 hours.',
  'Eat leftovers from the fridge within 2 days. Cooked rice should be eaten within 24 hours.',
  'Store raw meat in a sealed container on the bottom shelf, away from ready-to-eat foods.',
  'Defrost frozen food in the fridge, and cook it within 24 hours of defrosting.',
  'Reheat food until it is steaming hot throughout, and only reheat it once.',
  'Respect "use by" dates. "Best before" dates are about quality, not safety.',
];

export const shoppingChecklist = [
  { group: 'Farm shop or market', items: ['Eggs', 'Butter', 'Chicken', 'Onions', 'Seasonal greens', 'Potatoes', 'Two seasonal vegetables', 'Local sourdough bread'] },
  { group: 'Cupboard', items: ['Rice', 'Mild curry powder', 'Coconut milk', 'Tinned beans', 'Chopped tomatoes', 'Porridge oats', 'Extra virgin olive oil'] },
  { group: 'Fridge and freezer', items: ['Milk', 'Plain yoghurt', 'Cheese', 'Frozen peas or mixed vegetables', 'Frozen berries'] },
  { group: 'Fruit', items: ['Apples', 'Bananas', 'Seasonal fruit'] },
];

export const plateGroups = [
  { key: 'protein', title: 'Pick your protein', colour: 'blue', options: ['Beef', 'Chicken', 'Fish', 'Eggs', 'Beans', 'Lentils', 'Natural dairy', 'Tofu or other plant protein'] },
  { key: 'fuel', title: 'Add some fuel', colour: 'amber', options: ['Potatoes', 'Rice', 'Oats', 'Sweet potatoes', 'Sourdough bread', 'Pasta', 'Other grains'] },
  { key: 'colour', title: 'Add colour', colour: 'green', options: ['Carrots', 'Cabbage', 'Broccoli', 'Peas', 'Spinach', 'Seasonal vegetables', 'Fruit'] },
  { key: 'fat', title: 'Choose your fats', colour: 'gold', options: ['Extra virgin olive oil', 'Nuts and seeds', 'Avocado', 'A little butter or ghee'] },
  { key: 'drink', title: 'Add hydration', colour: 'sky', options: ['Water', 'Milk', 'Tea or coffee', 'Sparkling water'] },
];

export const vegetarianProteins = ['Eggs', 'Beans', 'Lentils', 'Natural dairy', 'Tofu or other plant protein'];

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

export const challengeSteps = [
  { title: 'Shop simple', body: 'Try a local farm shop, market or your usual shop. Pick your protein, potatoes and two seasonal vegetables. Shop where it suits your budget.' },
  { title: 'Check the label', body: 'Use the barcode as a cue to read the label. Simple staples like milk, plain oats and tinned beans can still fit.' },
  { title: 'See what you notice', body: 'Give it 30 days. Each week, note what you notice about your energy, sleep, mood, focus, digestion and appetite.' },
];

export const challengeEncourages = [
  'Rely less on heavily processed foods',
  'Choose simple, recognisable ingredients',
  'Include a suitable protein source in meals',
  'Eat a variety of vegetables and fruit',
  'Understand carbohydrates, fats, oils, fibre, vitamins and minerals',
  'Stay hydrated',
  'Explore local food producers',
  'Read ingredient labels',
  'Notice your sleep, mood, energy, focus and digestion',
];
