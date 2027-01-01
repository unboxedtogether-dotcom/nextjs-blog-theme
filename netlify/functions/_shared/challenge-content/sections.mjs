import { absorptionInfluences, absorptionLevels, gutAreas, gutJourney, nutrients, nutrientsTogether, questionOrder } from './body.mjs';
import {
  additiveCategories, additiveConcepts, additiveFields, additiveReasons, challengeEncourages, challengeSteps, exampleLabel, farmerQuestions, farmingSections,
  foodJourney, labelTopics, plateCook, plateGroups, recipeFilters, recipes, shoppingChecklist, storageRules, sundayPrep, swapCategories, upf, vegetarianProteins,
} from './food.mjs';
import { CONTENT_META, references, referenceTypes } from './references.mjs';
import { milestones } from '../../../../utils/barcode-challenge/schedule.mjs';

// The complete Barcode Challenge, one payload per page of the participant
// area. Served only by /api/barcode-challenge/content, after the server has
// confirmed the member is taking part. The page names and order are public and
// live in utils/barcode-challenge/public-content.mjs.
const sections = {
  start: {
    heading: 'What is the Barcode Challenge?',
    intro: 'The barcode is a visual reminder: before you buy, pause, turn the pack over and read the ingredients.',
    encourages: { title: 'For 30 days, the challenge encourages you to:', items: challengeEncourages },
    callout: {
      title: 'Having a barcode does not make a food unhealthy',
      body: 'Milk, plain oats, rice, tinned beans, frozen vegetables and other minimally processed foods can all fit within the challenge. The objective is to understand food, not to create fear around it.',
    },
    steps: challengeSteps,
    message: 'Try it with us. Tell us how you feel after 30 days. Will you want to go back?',
    milestones,
    missedDay: {
      title: 'Missing a day is not failure',
      body: 'Eating something from a packet, missing a check-in or pausing for a week is all part of real life. Pick up where you left off.',
      note: 'Wellbeing scores are self-reported indicators, not medical measurements or diagnoses. Changes you notice may have many causes. Health questions are optional and need your separate consent; you can join and download the guide without them.',
    },
  },
  nutrition: {
    heading: 'Your body doesn’t just need calories. It needs nutrients to function.',
    intro: 'Open any card for a simple explanation, then expand further for the science.',
    questionOrder, nutrients, nutrientsTogether,
  },
  gut: {
    heading: 'Eating nutrients and absorbing nutrients are two different things.',
    intro: 'Your gut is the gateway between your food and your body.',
    gutJourney, absorptionLevels, gutAreas,
    absorption: { title: 'What can affect how much you absorb?', items: absorptionInfluences },
    additives: {
      title: 'Food additives, processing and your gut',
      lead: 'Do you know what is in the food you eat every day, and why it is there?',
      reasonsIntro: 'Manufacturers use additives for many reasons:',
      reasons: additiveReasons,
      approval: 'Every additive used in the UK has been assessed and approved. That tells us a lot about safety at permitted levels — and research continues, especially on the gut. Here is what is known, what is being studied and what is still unanswered.',
      fields: additiveFields,
      categories: additiveCategories,
      emulsifiers: {
        title: 'A note on the emulsifier research',
        body: 'Changes to gut bacteria in a study do not automatically mean that nutrient absorption has been reduced, or that health has been harmed. The strongest evidence so far comes from animal studies, with a small number of human studies. We will update this section as evidence develops.',
      },
      conceptsTitle: 'Understanding the evidence on additives',
      concepts: additiveConcepts,
      refs: ['fsaAdditives', 'fsaENumbers', 'efsaAdditives'],
    },
    upf,
  },
  sourcing: {
    heading: 'Your food needs feeding too.',
    intro: 'Before food reaches your plate, it has its own journey. The soil, growing conditions, animal feed, farming practices, storage and processing can all influence different aspects of the food you consume.',
    foodJourney, farmingSections,
    farmer: {
      title: 'Know your farmer',
      body: 'Questions you can ask a local supplier. Most farmers are glad to talk about their work — ask with curiosity, and you will learn a lot.',
      questions: farmerQuestions,
      message: 'Know your food. Know its source. Know your farmer.',
    },
  },
  meals: {
    heading: 'Build your plate. Fuel your body.',
    intro: 'Pick one protein, one starchy food and a generous helping of veg. Add a little fat, and a drink.',
    plate: { groups: plateGroups, vegetarianProteins, cook: plateCook },
    recipes: { title: 'Simple meals and recipes', intro: 'Start with the three meals from the guide. More recipes are on the way. No calorie counting needed.', filters: recipeFilters, items: recipes },
    sundayPrep: {
      title: 'The two-hour Sunday food preparation guide',
      intro: 'A little preparation can make the whole week easier. Eating differently does not have to mean cooking for hours every day.',
      steps: sundayPrep,
    },
    storage: { title: 'Storing, cooling and reheating safely', rules: storageRules, refs: ['chilling', 'dates'] },
    shopping: { title: 'Your shopping checklist', groups: shoppingChecklist },
  },
  swaps: {
    heading: 'The Unboxed food swap library',
    intro: 'Simple alternatives to some heavily processed convenience products. Not every product in a category is a poor choice — compare labels, and choose what works for your budget and routine.',
    swapCategories,
  },
  labels: {
    heading: 'Understanding food labels',
    intro: 'The label is where the barcode challenge happens. Select any ingredient on this fictional example to see why it might be there.',
    exampleLabel, labelTopics,
    refs: ['labels', 'nutritionLabelling', 'labellingRules', 'allergy', 'dates'],
  },
};

// Every source a section cites, wherever it is nested.
function citedKeys(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach((item) => citedKeys(item, found));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'refs' && Array.isArray(item)) item.forEach((ref) => found.add(ref));
      else citedKeys(item, found);
    }
  }
  return found;
}

export const sectionKeys = Object.keys(sections);
export function loadSection(key) {
  if (!Object.hasOwn(sections, key)) return null;
  const content = sections[key];
  return {
    section: key,
    content,
    references: Object.fromEntries([...citedKeys(content)].filter((ref) => references[ref]).map((ref) => [ref, references[ref]])),
    referenceTypes,
    review: { preparedOn: CONTENT_META.preparedOn, status: CONTENT_META.reviewStatus },
  };
}
