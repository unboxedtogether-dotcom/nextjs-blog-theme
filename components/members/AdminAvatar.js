import { useState } from 'react';

// A member's profile picture for the team area (served only to admins),
// or the UB symbol when they have not added one.
export default function AdminAvatar({ id, name, hasPhoto, size = 'sm' }) {
  const [failed, setFailed] = useState(false);
  const show = hasPhoto && !failed;
  return (
    <span className={`member-avatar member-avatar-${size}${show ? '' : ' member-avatar--placeholder'}`} aria-hidden={!show}>
      {show
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`/api/admin/members?avatar=${encodeURIComponent(id)}`} alt={`Profile picture of ${name || 'member'}`} loading="lazy" onError={() => setFailed(true)} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src="/images/brand/ub-symbol.png" alt="" className="member-avatar__ub" />}
    </span>
  );
}
