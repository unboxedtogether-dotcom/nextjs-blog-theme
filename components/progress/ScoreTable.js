import { Change } from './ScoreChart';
import { weekLabel } from '../../utils/progress-timeline.mjs';

const formatDay = (week) => {
  const value = week.entryDate ? `${week.entryDate}T12:00:00Z` : week.submittedAt;
  return value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
};
const noScore = { missed: 'No check-in', due: 'Due this week', incomplete: 'Not enough answers' };

// The same figures as a chart, as a table: for screen readers and for anyone
// who finds numbers easier to read than a line.
export default function ScoreTable({ weeks, caption, summary = 'View as a table' }) {
  return (
    <details className="score-table">
      <summary>{summary}<span className="sr-only">: {caption}</span></summary>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead><tr><th scope="col">Week</th><th scope="col">Date</th><th scope="col">Score</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {weeks.slice().reverse().map((week) => (
            <tr key={week.weekNumber}>
              <th scope="row">{weekLabel(week.weekNumber)}</th>
              <td>{formatDay(week)}</td>
              <td>{week.status === 'complete' ? `${Math.round(week.overall)}/100` : noScore[week.status]}</td>
              <td>{week.status === 'complete' && week.change !== null ? <Change delta={week.change} comparedWeek={week.previousWeekNumber} compact /> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
