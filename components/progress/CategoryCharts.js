import ScoreChart, { Change } from './ScoreChart';
import ScoreTable from './ScoreTable';
import { scoreCategories } from '../../utils/progress-checkin.mjs';
import { categoryWeeks, latestCategoryScores, weekLabel, weeksInPeriod } from '../../utils/progress-timeline.mjs';

// One chart per scored area, using the category scores already saved with each
// check-in. Follows the time period chosen above the overall chart.
export default function CategoryCharts({ weeks, period }) {
  const latest = latestCategoryScores(weeks);
  return (
    <section className="category-charts" aria-labelledby="category-charts-heading">
      <h2 id="category-charts-heading">Each area over time</h2>
      <p className="progress-history__intro">Your own scores out of 100 in each area. Changes compare with the last week that had a score in that area.</p>
      <div className="category-charts__grid">
        {scoreCategories.map((category, index) => {
          const all = categoryWeeks(weeks, category.key);
          const visible = weeksInPeriod(all, period);
          const now = latest[index];
          const headingId = `area-${category.key}-heading`;
          const label = `${category.fullLabel} score over time`;
          return (
            <article key={category.key} className="profile-panel category-chart" aria-labelledby={headingId}>
              <div className="category-chart__head">
                <h3 id={headingId}>{category.fullLabel}</h3>
                <p>{now.score === null ? 'No score yet' : <><strong>{Math.round(now.score)}<em>/100</em></strong> {weekLabel(now.weekNumber)}{now.change !== null && <> · <Change delta={now.change} comparedWeek={now.previousWeekNumber} compact /></>}</>}</p>
              </div>
              <ScoreChart
                weeks={visible}
                baselineScore={all[0]?.status === 'complete' ? all[0].overall : null}
                label={label}
                compact
                emptyText={now.score === null ? 'This chart starts once you have answered all the required questions in this area.' : 'No scores in this time period. Choose a longer period above.'}
              />
              <ScoreTable weeks={visible} caption={label} />
            </article>
          );
        })}
      </div>
    </section>
  );
}
