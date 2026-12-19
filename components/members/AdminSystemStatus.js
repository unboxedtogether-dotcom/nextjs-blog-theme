import BrandLoader from '../BrandLoader';
import { Icon, StatusPill, formatDateTime, useAdminData } from './AdminUi';

const tone = { working: 'green', attention: 'amber', configuration: 'red', unable: 'grey' };

// Restricted System status. Each check needs evidence, not just a setting.
export default function AdminSystemStatus() {
  const { data, loading, error, reload } = useAdminData('/api/admin/system-status');
  if (loading && !data) return <BrandLoader label="Running system checks…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const counts = data.checks.reduce((all, check) => ({ ...all, [check.status]: (all[check.status] || 0) + 1 }), {});
  return (
    <section className="profile-panel">
      <div className="admin-panel-head">
        <h2>System status</h2>
        <button className="member-button secondary" type="button" onClick={reload} disabled={loading}><Icon name="refresh" size={18} /> {loading ? 'Checking…' : 'Check again'}</button>
      </div>
      <p className="dashboard-note">Checked {formatDateTime(data.checkedAt)} · {data.environment === 'production' ? 'Live site' : `Test environment (${data.environment})`} · {counts.working || 0} working · {counts.attention || 0} need attention · {counts.configuration || 0} need configuration · {counts.unable || 0} unable to verify</p>
      <p className="settings-note">A service is only shown as Working when there is evidence it works (a successful call, a recent accepted email, a processed webhook or a stored file), never just because a setting exists. No keys, tokens or passwords are shown here.</p>
      <ul className="admin-status-list">
        {data.checks.map((check) => (
          <li key={check.key} className={`is-${tone[check.status]}`}>
            <div className="admin-status-list__head"><h3>{check.title}</h3><StatusPill tone={tone[check.status]}>{check.label}</StatusPill></div>
            <p>{check.summary}</p>
            {(check.lastSuccessAt || check.checkedAt || check.latencyMs !== undefined) && (
              <details><summary>Technical details</summary>
                <dl className="submission-meta">
                  {check.lastSuccessAt && <div><dt>Last successful activity</dt><dd>{formatDateTime(check.lastSuccessAt)}</dd></div>}
                  {check.checkedAt && <div><dt>Checked</dt><dd>{formatDateTime(check.checkedAt)}</dd></div>}
                  {check.latencyMs !== undefined && <div><dt>Response time</dt><dd>{check.latencyMs} ms</dd></div>}
                </dl>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
