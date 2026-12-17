import { useState } from 'react';

// The image URL is only readable by the signed-in owner; `version` busts the private cache after a change.
// `fallbackSrc` (e.g. a Google sign-in photo) is used when no photo was uploaded.
// Members without any photo see the UB symbol as their placeholder.
export default function MemberAvatar({ name, version, fallbackSrc, size = 'md', decorative = false }) {
  const [failed, setFailed] = useState('');
  // Private, owner-only image: it cannot go through the public image CDN.
  const src = version ? `/api/member/avatar?v=${encodeURIComponent(version)}` : fallbackSrc;
  const showImage = src && failed !== src;
  return (
    <span className={`member-avatar member-avatar-${size}${showImage ? '' : ' member-avatar--placeholder'}`} aria-hidden={decorative || !showImage}>
      {showImage
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt={decorative ? '' : `Profile picture of ${name}`} referrerPolicy="no-referrer" onError={() => setFailed(src)} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src="/images/brand/ub-symbol.png" alt="" className="member-avatar__ub" />}
    </span>
  );
}
