// Sources cited on the Barcode Challenge pages. Every link was opened and
// returned a live page on 8 December 2026. `type` tells readers what kind of
// evidence it is, so human research is never confused with animal studies.
//
// Before launch, each claim on the page should be checked against these
// sources by a suitably qualified reviewer (see CONTENT_META.reviewStatus).

export const CONTENT_META = {
  preparedOn: '2026-12-08',
  linksCheckedOn: '2026-12-08',
  reviewStatus: 'Draft educational content prepared December 2026. Awaiting review by a qualified nutrition professional before launch.',
};

export const referenceTypes = {
  guidance: 'Official guidance',
  review: 'Review or report',
  human: 'Human study',
  animal: 'Animal study',
};

export const references = {
  eatwell: { title: 'The Eatwell Guide', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/' },
  balanced: { title: 'Eating a balanced diet', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/eating-a-balanced-diet/' },
  meat: { title: 'Meat in your diet', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/meat-nutrition/' },
  fish: { title: 'Fish and shellfish', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/fish-and-shellfish-nutrition/' },
  vegan: { title: 'The vegan diet', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/the-vegan-diet/' },
  starchy: { title: 'Starchy foods and carbohydrates', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/starchy-foods-and-carbohydrates/' },
  sacnCarbs: { title: 'Carbohydrates and Health report (SACN, 2015)', publisher: 'Scientific Advisory Committee on Nutrition, GOV.UK', type: 'review', url: 'https://www.gov.uk/government/publications/sacn-carbohydrates-and-health-report' },
  fats: { title: 'Fat: the facts', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/different-fats-nutrition/' },
  sacnFats: { title: 'Saturated fats and health (SACN, 2019)', publisher: 'Scientific Advisory Committee on Nutrition, GOV.UK', type: 'review', url: 'https://www.gov.uk/government/publications/saturated-fats-and-health-sacn-report' },
  fibre: { title: 'How to get more fibre into your diet', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/digestive-health/how-to-get-more-fibre-into-your-diet/' },
  water: { title: 'Water, drinks and your health', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/' },
  salt: { title: 'Salt: the facts', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/salt-nutrition/' },
  sugar: { title: 'Sugar: the facts', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-types/how-does-sugar-in-our-diet-affect-our-health/' },
  vitamins: { title: 'Vitamins and minerals', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/' },
  vitA: { title: 'Vitamin A', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-a/' },
  vitB: { title: 'B vitamins and folic acid', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-b/' },
  vitC: { title: 'Vitamin C', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-c/' },
  vitD: { title: 'Vitamin D', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-d/' },
  sacnVitD: { title: 'Vitamin D and Health report (SACN, 2016)', publisher: 'Scientific Advisory Committee on Nutrition, GOV.UK', type: 'review', url: 'https://www.gov.uk/government/publications/sacn-vitamin-d-and-health-report' },
  vitE: { title: 'Vitamin E', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-e/' },
  vitK: { title: 'Vitamin K', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-k/' },
  calcium: { title: 'Calcium', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/calcium/' },
  iron: { title: 'Iron', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/iron/' },
  iodine: { title: 'Iodine', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/iodine/' },
  otherMinerals: { title: 'Other vitamins and minerals (including magnesium, zinc, potassium, selenium and phosphorus)', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/others/' },
  whoDiet: { title: 'Healthy diet fact sheet', publisher: 'World Health Organization', type: 'guidance', url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet' },
  fsaAdditives: { title: 'Food additives', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/safety-hygiene/food-additives' },
  fsaENumbers: { title: 'Approved additives and E numbers', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/business-guidance/approved-additives-and-e-numbers' },
  efsaAdditives: { title: 'Food additives', publisher: 'European Food Safety Authority', type: 'guidance', url: 'https://www.efsa.europa.eu/en/topics/topic/food-additives' },
  chassaing2015: { title: 'Dietary emulsifiers impact the mouse gut microbiota promoting colitis and metabolic syndrome (Chassaing et al., Nature, 2015)', publisher: 'Nature', type: 'animal', url: 'https://doi.org/10.1038/nature14232' },
  chassaing2022: { title: 'Randomized controlled-feeding study of dietary emulsifier carboxymethylcellulose reveals detrimental impacts on the gut microbiota and metabolome (Chassaing et al., Gastroenterology, 2022)', publisher: 'Gastroenterology', type: 'human', url: 'https://doi.org/10.1053/j.gastro.2021.11.006' },
  hall2019: { title: 'Ultra-processed diets cause excess calorie intake and weight gain: an inpatient randomized controlled trial of ad libitum food intake (Hall et al., Cell Metabolism, 2019)', publisher: 'Cell Metabolism', type: 'human', url: 'https://doi.org/10.1016/j.cmet.2019.05.008' },
  nova: { title: 'Ultra-processed foods: what they are and how to identify them (Monteiro et al., Public Health Nutrition, 2019)', publisher: 'Public Health Nutrition', type: 'review', url: 'https://doi.org/10.1017/S1368980018003762' },
  labels: { title: 'How to read food labels', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/how-to-read-food-labels/' },
  nutritionLabelling: { title: 'Nutrition labelling', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/business-guidance/nutrition-labelling' },
  labellingRules: { title: 'Food labelling: giving food information to consumers', publisher: 'GOV.UK', type: 'guidance', url: 'https://www.gov.uk/guidance/food-labelling-giving-food-information-to-consumers' },
  dates: { title: 'Best before and use-by dates', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/safety-hygiene/best-before-and-use-by-dates' },
  chilling: { title: 'Chilling food safely', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/safety-hygiene/chilling' },
  allergy: { title: 'Food allergy and intolerance', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/safety-hygiene/food-allergy-and-intolerance' },
  acrylamide: { title: 'Acrylamide', publisher: 'Food Standards Agency', type: 'guidance', url: 'https://www.food.gov.uk/safety-hygiene/acrylamide' },
  organicRules: { title: 'Organic food: labelling rules', publisher: 'GOV.UK', type: 'guidance', url: 'https://www.gov.uk/guidance/organic-food-labelling-rules' },
  vmd: { title: 'Veterinary Medicines Directorate', publisher: 'GOV.UK', type: 'guidance', url: 'https://www.gov.uk/government/organisations/veterinary-medicines-directorate' },
  amr: { title: 'Antimicrobial resistance fact sheet', publisher: 'World Health Organization', type: 'guidance', url: 'https://www.who.int/news-room/fact-sheets/detail/antimicrobial-resistance' },
  eatingDisorders: { title: 'Eating disorders', publisher: 'NHS', type: 'guidance', url: 'https://www.nhs.uk/conditions/eating-disorders/' },
};
