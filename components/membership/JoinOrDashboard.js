import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../auth/AuthProvider';
import { joinHref } from '../../utils/membership-prompt';

// "Join for free" for guests, the dashboard for members. While the login state
// is still being checked, an invisible placeholder holds the space, so members
// never see a sign-up prompt flash and the page does not jump.
export default function JoinOrDashboard({ label = 'Join for free', memberLabel = 'Go to my dashboard', memberHref = '/members', className = 'ut-btn ut-btn--primary', from }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  if (loading) return <span className={`${className} is-pending`} aria-hidden="true">{label}</span>;
  if (user) return <Link href={memberHref} className={className}>{memberLabel}</Link>;
  return <Link href={joinHref(from ?? router.asPath)} className={className}>{label}</Link>;
}
