// The messages people see when signing in, using an emailed link or resetting a
// password fails. Errors are shaped as @netlify/identity delivers them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyAuthError, isBadLoginError, isResetSessionError, isUnconfirmedError, isUnknownAccountError, isUsedLinkError } from '../utils/auth-errors.js';

const identityError = (status, message) => Object.assign(new Error(message), { cause: { status } });

test('a refused login is explained without saying whether the account exists', () => {
  const wrong = identityError(400, 'invalid_grant: No user found with that email, or password invalid.');
  assert.equal(isBadLoginError(wrong), true);
  assert.match(friendlyAuthError(wrong), /email and password combination was not recognised/);
  assert.equal(friendlyAuthError(identityError(401, 'Unauthorized')), friendlyAuthError(wrong));
  assert.doesNotMatch(friendlyAuthError(wrong), /no user|no account|could not find/i);
});

test('an unverified email is told apart from a wrong password', () => {
  const error = identityError(400, 'invalid_grant: Email not confirmed');
  assert.equal(isUnconfirmedError(error), true);
  assert.equal(isBadLoginError(error), false);
  assert.match(friendlyAuthError(error), /confirm your email/);
});

test('used or expired links are recognised, but outages are not blamed on the link', () => {
  for (const status of [401, 404, 410, 422]) assert.equal(isUsedLinkError(identityError(status, 'User not found')), true);
  for (const error of [identityError(500, 'x'), identityError(429, 'x'), new Error('Failed to fetch')]) assert.equal(isUsedLinkError(error), false);
  assert.match(friendlyAuthError(new Error('Failed to fetch')), /could not connect/);
  assert.match(friendlyAuthError(identityError(429, 'x')), /Too many attempts/);
});

test('password recovery problems are recognised', () => {
  assert.equal(isUnknownAccountError(identityError(404, 'User not found')), true);
  assert.equal(isUnknownAccountError(identityError(500, 'x')), false);
  assert.equal(isResetSessionError(new Error('No user is currently logged in')), true);
  assert.equal(isResetSessionError(identityError(422, 'x')), false);
  assert.match(friendlyAuthError(identityError(422, 'x')), /at least 8 characters/);
});
