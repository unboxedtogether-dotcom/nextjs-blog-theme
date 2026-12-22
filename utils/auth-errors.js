// An account that exists but has not clicked its confirmation link yet.
export const isUnconfirmedError = (error) => /not confirmed|confirm your email/i.test(error?.message || '');
// Signing up again with an address that already has a confirmed account.
export const isAlreadyRegisteredError = (error) => /already (been )?registered|already exists/i.test(error?.message || '');

// The Identity service could not hand the email to the mail server, so
// nothing was sent (and, for a signup, no account was created).
export const isEmailDeliveryError = (error) => /error sending .*mail/i.test(error?.message || '');

// Identity errors arrive wrapped: the HTTP status is on the original error.
const authErrorStatus = (error) => error?.status ?? error?.cause?.status;
const isConnectionError = (error) => /failed to fetch|networkerror|load failed|network request failed/i.test(error?.message || '');

// The email and password were refused. The wording is the same whether or not
// the address has an account, so the form cannot be used to look people up.
export const isBadLoginError = (error) => !isUnconfirmedError(error) && (authErrorStatus(error) === 401 || /invalid_grant|no user found/i.test(error?.message || ''));

// An emailed link that Identity refused because it is out of date or already used.
export const isUsedLinkError = (error) => [400, 401, 404, 410, 422].includes(authErrorStatus(error));

// No account for this address. Never shown to the visitor: password recovery
// gives the same reply either way.
export const isUnknownAccountError = (error) => authErrorStatus(error) === 404;

// Choosing a new password needs the short session opened by the emailed link.
export const isResetSessionError = (error) => authErrorStatus(error) === 401 || /no user is currently logged in/i.test(error?.message || '');

export function friendlyAuthError(error) {
  const status = authErrorStatus(error);
  if (isEmailDeliveryError(error)) return 'We could not send your email just now, so nothing has been saved yet. Please try again a little later, or contact support@unboxedtogether.com if this keeps happening.';
  if (isUnconfirmedError(error)) return 'Please confirm your email before logging in. Check your inbox (and spam or junk folder) for the email from Unboxed Together.';
  if (isAlreadyRegisteredError(error)) return 'There is already an account for this email address. Please log in instead, or reset your password if you have forgotten it.';
  if (status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  if (isBadLoginError(error)) return 'That email and password combination was not recognised. Please check both and try again, or reset your password.';
  if (status === 403) return 'This action is not currently available. Please contact support if the problem continues.';
  if (status === 422) return 'Please check the details you entered. Passwords must be at least 8 characters.';
  if (isConnectionError(error)) return 'We could not connect. Please check your internet connection and try again.';
  return 'We could not complete that just now. Please try again in a moment, or contact support@unboxedtogether.com if it keeps happening.';
}

// Only same-site paths. Backslashes and control characters are refused because
// browsers treat a leading slash-backslash like `//`, which leaves the site.
export function safeReturnPath(value, fallback = '/members') {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return fallback;
  try {
    const base = 'https://unboxedtogether.invalid';
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    // Never return to a sign-in step itself, which would loop.
    if (/^\/(login|signup|forgot-password|reset-password|auth)(\/|$)/.test(url.pathname)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function educationReturnPath(value) {
  return typeof value === 'string' && /^\/education\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length<120 ? value : '';
}
