// The one button that matters for each kind of visitor. It only describes
// where to send someone; the server decides what they can open.
const SIGNUP = `/signup?next=${encodeURIComponent('/barcode-challenge?join=1')}`;
const JOIN = '/barcode-challenge#join';
const AREA = '/members/barcode-challenge';

export const GUEST_JOIN_LABEL = 'Join the Challenge — FREE';

const byStatus = {
  registered: { label: 'Open My Challenge', href: AREA },
  scheduled: { label: 'Open My Challenge', href: AREA },
  active: { label: 'Continue My Challenge', href: AREA },
  completed: { label: 'View My Challenge Results', href: `${AREA}#results` },
  withdrawn: { label: 'Rejoin the Challenge', href: JOIN },
};

export const isTakingPart = (status) => Boolean(status) && status !== 'withdrawn' && Object.hasOwn(byStatus, status);

export function challengeCta({ signedIn = false, status = null } = {}) {
  if (!signedIn) return { label: GUEST_JOIN_LABEL, href: SIGNUP };
  return (status && Object.hasOwn(byStatus, status) && byStatus[status]) || { label: 'Join the Challenge', href: JOIN };
}
