import { useEffect } from 'react';
import BrandLoader from '../BrandLoader';
import { AttentionList } from './AdminOverview';
import { Icon, formatDateTime, useAdminData } from './AdminUi';

// Items requiring attention: the daily management list on its own page.
export default function AdminAttention({ onNavigate, onAttention }) {
  const { data, loading, error, reload } = useAdminData('/api/admin/dashboard?view=attention');
  const total = data?.total;
  useEffect(() => { if (total !== undefined) onAttention?.(total); }, [total, onAttention]);
  if (loading && !data) return <BrandLoader label="Checking what needs attention…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  return (
    <section className="profile-panel admin-needs">
      <div className="admin-panel-head">
        <h2>Items requiring attention <small>{data.total} outstanding</small></h2>
        <button className="member-button secondary" type="button" onClick={reload} disabled={loading}><Icon name="refresh" size={18} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      <p className="dashboard-note">Updated {formatDateTime(data.generatedAt)}. Each item counts one underlying issue once and opens the exact records behind it. Counts update as soon as you return here after dealing with something.</p>
      <AttentionList items={data.attention} onNavigate={onNavigate} />
    </section>
  );
}
