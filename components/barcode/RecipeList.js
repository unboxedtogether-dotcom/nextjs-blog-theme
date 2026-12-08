import { useState } from 'react';
import { recipeFilters, recipes } from '../../utils/barcode-challenge/content-food.mjs';
import { Expand } from './Ui';

export default function RecipeList() {
  const [filter, setFilter] = useState('');
  const shown = recipes.filter((recipe) => !filter || recipe.tags.includes(filter));
  return (
    <div className="bc-recipes">
      <div className="bc-chips" role="group" aria-label="Filter recipes">
        <button type="button" className="bc-chip" aria-pressed={!filter} onClick={() => setFilter('')}>All</button>
        {recipeFilters.map(([key, label]) => <button key={key} type="button" className="bc-chip" aria-pressed={filter === key} onClick={() => setFilter(filter === key ? '' : key)}>{label}</button>)}
      </div>
      <p className="bc-small" role="status">{shown.length ? `${shown.length} ${shown.length === 1 ? 'recipe' : 'recipes'}` : 'No recipes match this filter yet — more are being added.'}</p>
      <div className="bc-recipe-grid">
        {shown.map((recipe) => (
          <article key={recipe.id} className="bc-recipe">
            <div className="bc-recipe__photo" role="img" aria-label={`Photograph of ${recipe.title} coming soon`}><span>{recipe.meal}</span></div>
            <div className="bc-recipe__body">
              <p className="bc-kicker">{recipe.meal}</p>
              <h4>{recipe.title}</h4>
              <dl className="bc-recipe__meta">
                <div><dt>Prep</dt><dd>{recipe.prep}</dd></div>
                <div><dt>Cook</dt><dd>{recipe.cook}</dd></div>
                <div><dt>Serves</dt><dd>{recipe.serves}</dd></div>
              </dl>
              <Expand title="Ingredients and method" level={5}>
                <h5>Ingredients</h5>
                <ul>{recipe.ingredients.map((item) => <li key={item}>{item}</li>)}</ul>
                <h5>Method</h5>
                <ol>{recipe.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                {recipe.sourdough && <p className="bc-tip"><strong>Buying sourdough:</strong> {recipe.sourdough}</p>}
                <p><strong>Add more:</strong> {recipe.additions}</p>
                <p><strong>Why it works:</strong> {recipe.nutrition}</p>
                <p><strong>Allergens:</strong> {recipe.allergens}</p>
                {recipe.safety && <p className="bc-tip"><strong>Food safety:</strong> {recipe.safety}</p>}
                <p><strong>Alternatives:</strong> {recipe.alternatives}</p>
              </Expand>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
