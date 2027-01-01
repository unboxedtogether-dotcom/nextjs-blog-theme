import { useState } from 'react';

// An interactive fictional label: select any ingredient to see why it is there.
export default function LabelExplorer({ label: exampleLabel }) {
  const [active, setActive] = useState(0);
  const item = exampleLabel.ingredients[active];
  return (
    <div className="bc-label">
      <div className="bc-label__pack">
        <p className="bc-label__name">{exampleLabel.name}</p>
        <ul className="bc-label__claims" aria-label="Front-of-pack claims">{exampleLabel.claims.map((claim) => <li key={claim}>{claim}</li>)}</ul>
        <p className="bc-label__heading" id="label-ingredients">Ingredients <span className="bc-small">(select one)</span></p>
        <div className="bc-label__ingredients" role="group" aria-labelledby="label-ingredients">
          {exampleLabel.ingredients.map((ingredient, index) => (
            <button key={ingredient.name} type="button" aria-pressed={active === index} className="bc-label__ingredient" onClick={() => setActive(index)}>
              {ingredient.name.includes('soya') ? <>Emulsifier (<strong>soya</strong> lecithins)</> : ingredient.name.startsWith('Oats') ? <><strong>Oats</strong> (32%)</> : ingredient.name}
            </button>
          ))}
        </div>
        <p className="bc-label__allergens"><strong>Allergy advice:</strong> {exampleLabel.allergens}</p>
        <table className="bc-label__table">
          <caption>Nutrition</caption>
          <thead><tr><th scope="col">Typical values</th><th scope="col">Per 100 g</th><th scope="col">{exampleLabel.serving}</th></tr></thead>
          <tbody>{exampleLabel.nutrition.map(([name, per100, perServing]) => <tr key={name}><th scope="row">{name}</th><td>{per100}</td><td>{perServing}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="bc-label__explain" aria-live="polite">
        <p className="bc-kicker">Why is it there?</p>
        <h3>{item.name}</h3>
        <p>{item.why}</p>
        <div className="bc-label__notice">
          <strong>What to notice on this label</strong>
          <ul>{exampleLabel.notice.map((point) => <li key={point}>{point}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}
