import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const text = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');

test('llms.txt follows the published structure and lists public pages only', () => {
  assert.match(text, /^# Unboxed Together\n\n> .+/);
  assert.equal(text.match(/^# /gm).length, 1);
  const links = [...text.matchAll(/^- \[[^\]]+\]\(([^)]+)\): \S/gm)].map((match) => match[1]);
  assert.ok(links.length >= 10);
  assert.equal(links.length, [...text.matchAll(/\]\(/g)].length);
  for (const link of links.filter((item) => !item.startsWith('mailto:'))) {
    const url = new URL(link);
    assert.equal(url.origin, 'https://unboxedtogether.com');
    assert.doesNotMatch(url.pathname, /^\/(members|onboarding|auth|api|\.netlify|login|signup|forgot-password|reset-password|analytics)(?:\/|$)|complete-guide|questionnaire/);
  }
  // Dates and countdowns would go stale.
  assert.doesNotMatch(text, /20(26|27)|days to go|starts/i);
});
