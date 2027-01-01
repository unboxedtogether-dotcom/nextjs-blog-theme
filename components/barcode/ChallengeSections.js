import Link from 'next/link';
import SupplierSearch from '../foodnetwork/SupplierSearch';
import LabelExplorer from './LabelExplorer';
import PlateBuilder from './PlateBuilder';
import RecipeList from './RecipeList';
import { EvidenceBadge, EvidenceList, Expand, Flow, Icon, References, evidenceLevels } from './Ui';

// Layout for each part of the participant area. Every word of challenge
// content arrives from the server as `content`; keep it out of this file,
// because page scripts are public.

function Start({ content }) {
  return (
    <>
      <div className="bc-two">
        <div>
          <h3 className="bc-h3">{content.encourages.title}</h3>
          <ul className="bc-ticks">{content.encourages.items.map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>
        </div>
        <div className="bc-callout"><h3>{content.callout.title}</h3><p>{content.callout.body}</p></div>
      </div>
      <h3 className="bc-h3">How to do it</h3>
      <ol className="bc-steps">{content.steps.map((step, index) => <li key={step.title}><span className="bc-steps__num">{index + 1}</span><h4>{step.title}</h4><p>{step.body}</p></li>)}</ol>
      <p className="bc-message">{content.message}</p>
      <h3 className="bc-h2" id="journey">Your 30-day journey</h3>
      <ol className="bc-milestones">{content.milestones.map((item) => <li key={item.key}><span className="bc-milestones__dot" aria-hidden="true" /><strong>{item.label}</strong><span>{item.detail}</span></li>)}</ol>
      <div className="bc-callout is-soft">
        <h3>{content.missedDay.title}</h3>
        <p>{content.missedDay.body}</p>
        <p className="bc-small">{content.missedDay.note}</p>
      </div>
    </>
  );
}

function NutrientCard({ nutrient, questionOrder }) {
  return (
    <Expand title={nutrient.title} subtitle={nutrient.tagline} icon={nutrient.icon} className="bc-card-expand">
      <p className="bc-simple">{nutrient.simple}</p>
      <dl className="bc-qa">
        {questionOrder.map(([key, label]) => nutrient.qa[key] && (
          <div key={key}><dt>{label}</dt><dd>{nutrient.qa[key]}</dd></div>
        ))}
        {nutrient.foods && <div><dt>What foods provide it?</dt><dd><ul className="bc-tags is-plain">{nutrient.foods.map((food) => <li key={food}>{food}</li>)}</ul></dd></div>}
        {nutrient.meals && <div><dt>Simple meal ideas</dt><dd>{nutrient.meals.join(' · ')}</dd></div>}
      </dl>
      {nutrient.comparison && (
        <div className="admin-table-wrap bc-table-wrap">
          <table className="bc-table">
            <caption>Comparing common oils and fats</caption>
            <thead><tr><th scope="col">Oil or fat</th><th scope="col">How it is made</th><th scope="col">Main fats</th><th scope="col">Practical uses</th><th scope="col">Notes</th></tr></thead>
            <tbody>{nutrient.comparison.map((row) => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.made}</td><td>{row.fats}</td><td>{row.uses}</td><td>{row.note}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {nutrient.subsections && (
        <div className="bc-sub">
          {nutrient.subsections.map((sub) => (
            <Expand key={sub.title} title={sub.title} level={4} className="is-nested"><p>{sub.body}</p><References keys={sub.refs} label="Source" /></Expand>
          ))}
        </div>
      )}
      <EvidenceList items={nutrient.evidence} />
      <References keys={nutrient.refs} />
    </Expand>
  );
}

function EvidenceLegend() {
  return (
    <details className="bc-legend">
      <summary>How we label the evidence</summary>
      <ul>{Object.entries(evidenceLevels).map(([key, info]) => <li key={key}><EvidenceBadge level={key} /> <strong>{info.label}.</strong> {info.description}</li>)}</ul>
      <p className="bc-small">We distinguish human research from animal and laboratory studies, and link to sources so you can check them yourself.</p>
    </details>
  );
}

function Nutrition({ content }) {
  const { nutrients, nutrientsTogether, questionOrder } = content;
  return (
    <>
      <EvidenceLegend />
      <div className="bc-card-grid">{nutrients.map((nutrient) => <NutrientCard key={nutrient.id} nutrient={nutrient} questionOrder={questionOrder} />)}</div>
      <div className="bc-together">
        <h3>{nutrientsTogether.heading}</h3>
        <ul>{nutrientsTogether.examples.map((item) => <li key={item.from}><span className="bc-together__pair"><strong>{item.from}</strong> <span aria-hidden="true">→</span><span className="sr-only">helps</span> <strong>{item.to}</strong></span><span>{item.text}</span></li>)}</ul>
        <p className="bc-message is-small">{nutrientsTogether.message}</p>
      </div>
    </>
  );
}

const badge = (level) => (level ? <EvidenceBadge level={level} /> : null);
const SmallCards = ({ items }) => <div className="bc-card-grid is-tight">{items.map((item) => <Expand key={item.title} title={item.title} badge={badge(item.evidence)} className="bc-card-expand is-small"><p>{item.body}</p></Expand>)}</div>;

function AdditiveCard({ item, fields }) {
  return (
    <Expand title={item.title} badge={<EvidenceBadge level={item.evidence} />} className="bc-card-expand">
      <dl className="bc-qa">
        {fields.map(([key, label]) => item[key] && <div key={key}><dt>{label}</dt><dd>{item[key]}</dd></div>)}
      </dl>
      <p className="bc-small">Look up individual additives in the <Link href="/additives">Unboxed Together Food Database</Link>.</p>
      <References keys={item.refs} />
    </Expand>
  );
}

function Gut({ content }) {
  const { absorption, absorptionLevels, additives, gutAreas, gutJourney, upf } = content;
  return (
    <>
      <EvidenceLegend />
      <Flow steps={gutJourney} label="How food becomes part of your body" />
      <div className="bc-levels">
        {absorptionLevels.map((level, index) => <div key={level.title} className="bc-level" style={{ '--level': index }}><strong>{level.title}</strong><span>{level.body}</span></div>)}
      </div>
      <SmallCards items={gutAreas} />
      <div className="bc-callout is-soft"><h3>{absorption.title}</h3><ul>{absorption.items.map((item) => <li key={item}>{item}</li>)}</ul></div>

      <h3 className="bc-h2" id="additives">{additives.title}</h3>
      <p className="bc-lead">{additives.lead}</p>
      <p>{additives.reasonsIntro}</p>
      <ul className="bc-tags">{additives.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
      <p>{additives.approval}</p>
      <div className="bc-card-grid">{additives.categories.map((item) => <AdditiveCard key={item.id} item={item} fields={additives.fields} />)}</div>
      <div className="bc-callout is-soft"><h3>{additives.emulsifiers.title}</h3><p>{additives.emulsifiers.body}</p></div>
      <h3 className="bc-h3">{additives.conceptsTitle}</h3>
      <SmallCards items={additives.concepts} />
      <Expand title={upf.heading} subtitle="Food structure, nutrient density, palatability and the NOVA system" className="bc-card-expand is-wide" level={3}>
        <p>{upf.intro}</p>
        <ol className="bc-nova">{upf.nova.map((item) => <li key={item.group}><strong>{item.group}: {item.title}</strong><span>{item.examples}</span></li>)}</ol>
        {upf.points.map((point) => <p key={point.title}><strong>{point.title}.</strong> {point.body} {badge(point.evidence)}</p>)}
        <References keys={upf.refs} />
      </Expand>
      <References keys={additives.refs} label="Official additive guidance" />
    </>
  );
}

const farmingIcons = { soil: 'soil', livestock: 'farmer' };
function Sourcing({ content }) {
  const { farmer, farmingSections, foodJourney } = content;
  return (
    <>
      <Flow steps={foodJourney} label="The journey of your food" />
      <div className="bc-card-grid is-wide">
        {farmingSections.map((section) => (
          <Expand key={section.id} title={section.title} icon={farmingIcons[section.id] || 'leaf'} className="bc-card-expand">
            {section.body.map((paragraph) => <p key={paragraph.slice(0, 30)}>{paragraph}</p>)}
            <EvidenceList items={section.evidence} />
            <References keys={section.refs} />
          </Expand>
        ))}
      </div>
      <div className="bc-farmer">
        <h3>{farmer.title}</h3>
        <p>{farmer.body}</p>
        <ul className="bc-farmer__grid">{farmer.questions.map((item) => <li key={item.q}><details><summary>{item.q}</summary><p>{item.why}</p></details></li>)}</ul>
        <p className="bc-message">{farmer.message}</p>
      </div>
      <h3 className="bc-h2" id="local-food">Find your local food suppliers</h3>
      <p>Search farms, farm shops, butchers, bakeries, dairies and growers reviewed and approved for inclusion by Unboxed Together.</p>
      <SupplierSearch compact />
    </>
  );
}

function printChecklist(groups) {
  const win = window.open('', '_blank', 'width=720,height=900');
  if (!win) return;
  const lists = groups.map((group) => `<h2>${group.group}</h2><ul>${group.items.map((item) => `<li>☐ ${item}</li>`).join('')}</ul>`).join('');
  win.document.write(`<!doctype html><html lang="en-GB"><head><title>Barcode Challenge shopping checklist</title><style>body{font-family:Arial,sans-serif;color:#14182b;padding:24px}h1{color:#1843f4;font-size:22px}h2{font-size:16px;margin:18px 0 6px;border-bottom:2px solid #ee9f27}ul{list-style:none;padding:0;columns:2}li{padding:4px 0;font-size:15px}p{font-size:12px;color:#5b5f68}</style></head><body><h1>The 30-Day Barcode Challenge — simple first shop</h1>${lists}<h2>My extras</h2><ul><li>☐ ____________</li><li>☐ ____________</li><li>☐ ____________</li><li>☐ ____________</li></ul><p>Shop where it suits your budget. Use the barcode as a cue to read the label. Unboxed Together · unboxedtogether.com</p></body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

function Meals({ content }) {
  const { plate, recipes, shopping, storage, sundayPrep } = content;
  return (
    <>
      <ul className="bc-tags bc-page-links">
        <li><a href="#plate">Plate Builder</a></li><li><a href="#recipes">Recipes</a></li><li><a href="#sunday-prep">Sunday prep</a></li><li><a href="#shopping">Shopping checklist</a></li>
      </ul>
      <div id="plate"><PlateBuilder {...plate} /></div>
      <h3 className="bc-h2" id="recipes">{recipes.title}</h3>
      <p>{recipes.intro}</p>
      <RecipeList recipes={recipes.items} filters={recipes.filters} />
      <h3 className="bc-h2" id="sunday-prep">{sundayPrep.title}</h3>
      <p>{sundayPrep.intro}</p>
      <ol className="bc-timeline">{sundayPrep.steps.map((step) => <li key={step.title}><span className="bc-timeline__time">{step.time}</span><h4>{step.title}</h4><p>{step.body}</p></li>)}</ol>
      <div className="bc-callout is-soft">
        <h3>{storage.title}</h3>
        <ul>{storage.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        <References keys={storage.refs} label="Food Standards Agency guidance" />
      </div>
      <h3 className="bc-h2" id="shopping">{shopping.title}</h3>
      <div className="bc-shopping">{shopping.groups.map((group) => <section key={group.group}><h4>{group.group}</h4><ul>{group.items.map((item) => <li key={item}>{item}</li>)}</ul></section>)}</div>
      <p><button type="button" className="ut-btn ut-btn--secondary" onClick={() => printChecklist(shopping.groups)}><Icon name="print" size={20} /> Print the shopping checklist</button></p>
    </>
  );
}

function Swaps({ content }) {
  return (
    <div className="bc-card-grid">
      {content.swapCategories.map((item) => (
        <Expand key={item.category} title={item.category} subtitle={item.swap} className="bc-card-expand is-small">
          <dl className="bc-qa">
            <div><dt>Why consider an alternative?</dt><dd>{item.why}</dd></div>
            <div><dt>Ingredients worth understanding</dt><dd>{item.ingredients}</dd></div>
            <div><dt>A practical alternative</dt><dd>{item.swap}</dd></div>
            <div><dt>How to prepare it</dt><dd>{item.how}</dd></div>
            <div><dt>Affordable options</dt><dd>{item.budget}</dd></div>
            <div><dt>Nutritional considerations</dt><dd>{item.nutrition}</dd></div>
          </dl>
        </Expand>
      ))}
    </div>
  );
}

function Labels({ content }) {
  return (
    <>
      <LabelExplorer label={content.exampleLabel} />
      <SmallCards items={content.labelTopics} />
      <References keys={content.refs} />
    </>
  );
}

export const sectionViews = { start: Start, nutrition: Nutrition, gut: Gut, sourcing: Sourcing, meals: Meals, swaps: Swaps, labels: Labels };
