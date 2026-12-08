import { useMemo, useState } from 'react';
import { plateGroups, vegetarianProteins } from '../../utils/barcode-challenge/content-food.mjs';

const cookProtein = {
  Beef: 'pan-fried or slow-cooked beef', Chicken: 'roast or pan-fried chicken', Fish: 'baked fish', Eggs: 'two eggs, fried or scrambled',
  Beans: 'warm beans in tomato sauce', Lentils: 'a simple lentil stew', 'Natural dairy': 'plain yoghurt or a little cheese', 'Tofu or other plant protein': 'crispy pan-fried tofu',
};
const cookFuel = {
  Potatoes: 'potatoes roasted or boiled with their skins on', Rice: 'rice', Oats: 'porridge oats', 'Sweet potatoes': 'baked sweet potato',
  'Sourdough bread': 'a slice of sourdough', Pasta: 'pasta', 'Other grains': 'a wholegrain such as barley or bulgur wheat',
};
const cookColour = {
  Carrots: 'carrots', Cabbage: 'shredded cabbage', Broccoli: 'steamed broccoli', Peas: 'peas', Spinach: 'wilted spinach',
  'Seasonal vegetables': 'whatever vegetables are in season', Fruit: 'fruit on the side',
};
const cookFat = {
  'Extra virgin olive oil': 'a drizzle of extra virgin olive oil', 'Nuts and seeds': 'a sprinkle of nuts or seeds', Avocado: 'some sliced avocado',
  'A little butter or ghee': 'a little butter or ghee', 'Rapeseed oil': 'a little rapeseed oil for cooking',
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export default function PlateBuilder() {
  const [choice, setChoice] = useState({});
  const [vegetarian, setVegetarian] = useState(false);
  const groups = useMemo(() => plateGroups.map((group) => (group.key === 'protein' && vegetarian
    ? { ...group, options: group.options.filter((option) => vegetarianProteins.includes(option)) } : group)), [vegetarian]);

  const choose = (key, value) => setChoice((current) => ({ ...current, [key]: current[key] === value ? undefined : value }));
  const surprise = () => setChoice(Object.fromEntries(groups.map((group) => [group.key, pick(group.options)])));
  const complete = ['protein', 'fuel', 'colour'].every((key) => choice[key]);
  const idea = complete
    ? `Try ${cookProtein[choice.protein]} with ${cookFuel[choice.fuel]} and ${cookColour[choice.colour]}${choice.fat ? `, finished with ${cookFat[choice.fat]}` : ''}${choice.drink ? `. Drink: ${choice.drink.toLowerCase()}.` : '.'}`
    : '';

  return (
    <div className="bc-plate">
      <div className="bc-plate__visual" aria-hidden="true">
        <svg viewBox="0 0 220 220" className="bc-plate__svg">
          <circle cx="110" cy="110" r="104" className="bc-plate__rim" />
          <path d="M110 110 L110 16 A94 94 0 0 1 204 110 Z" className={`bc-plate__seg is-protein ${choice.protein ? 'is-on' : ''}`} />
          <path d="M110 110 L204 110 A94 94 0 0 1 110 204 Z" className={`bc-plate__seg is-fuel ${choice.fuel ? 'is-on' : ''}`} />
          <path d="M110 110 L110 204 A94 94 0 0 1 110 16 Z" className={`bc-plate__seg is-colour ${choice.colour ? 'is-on' : ''}`} />
          <text x="150" y="70" textAnchor="middle" className="bc-plate__label">Protein</text>
          <text x="150" y="158" textAnchor="middle" className="bc-plate__label">Fuel</text>
          <text x="62" y="114" textAnchor="middle" className="bc-plate__label">Colour</text>
        </svg>
        <div className="bc-plate__sides">
          <span className={`bc-plate__fat ${choice.fat ? 'is-on' : ''}`}>Fats</span>
          <span className={`bc-plate__drink ${choice.drink ? 'is-on' : ''}`}>Drink</span>
        </div>
      </div>
      <div className="bc-plate__controls">
        <div className="bc-plate__tools">
          <label className="check-row bc-inline-check"><input type="checkbox" checked={vegetarian} onChange={(event) => { setVegetarian(event.target.checked); setChoice((current) => ({ ...current, protein: undefined })); }} /><span>Vegetarian options only</span></label>
          <button className="text-button inline" type="button" onClick={surprise}>Surprise me</button>
          <button className="text-button inline" type="button" onClick={() => setChoice({})}>Clear</button>
        </div>
        {groups.map((group) => (
          <fieldset key={group.key} className={`bc-plate__group is-${group.colour}`}>
            <legend>{group.title}</legend>
            <div className="bc-chips">
              {group.options.map((option) => (
                <button key={option} type="button" className="bc-chip" aria-pressed={choice[group.key] === option} onClick={() => choose(group.key, option)}>{option}</button>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="bc-plate__idea" role="status" aria-live="polite">
          {idea ? <><strong>Your meal idea</strong><p>{idea}</p></> : <p>Pick a protein, some fuel and some colour to see a simple meal idea.</p>}
        </div>
        <p className="bc-small">A flexible guide, not a fixed portion rule. Adjust amounts to your appetite, activity, age and any dietary needs — and to your budget.</p>
      </div>
    </div>
  );
}
