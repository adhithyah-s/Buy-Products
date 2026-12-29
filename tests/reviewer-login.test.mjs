import test from 'node:test';
import assert from 'node:assert/strict';
import {loginEmail, reviewerEmail, reviewerLoginId, suggestUsername} from '../supabase/functions/_shared/reviewer-login.ts';

test('suggested and edited usernames round trip through reviewer sign-in', () => {
  assert.equal(suggestUsername(' Ravi   Kumar '), 'ravi-kumar');
  assert.equal(loginEmail('Ravi Kumar'), 'ravi-kumar@review.buy-products.local');
  for (const username of ['ra','ravi-kumar','ravi_2','z'.repeat(32)]) {
    const email = reviewerEmail(username);
    assert.equal(reviewerLoginId(email), username);
    assert.equal(loginEmail(' '+username.toUpperCase()+' '), email);
    assert.equal(loginEmail(email), email);
  }
});

test('preserves business emails and previous full or shortened reviewer IDs', () => {
  const old = 'review-a11bb222-0011-4222-a333-445566778899';
  const email = old+'@review.buy-products.local';
  assert.equal(loginEmail(old), email);
  assert.equal(loginEmail(email), email);
  assert.equal(reviewerLoginId(email), old);
  assert.equal(reviewerEmail(old), null);
  assert.equal(loginEmail(' buyer+1@example.org '), 'buyer+1@example.org');
});

test('new reviewer usernames cannot specify an email or override the login domain', () => {
  for (const bad of ['', ' ', 'x', '-abc', 'foo bar', 'abc@company.com', 'a'.repeat(33), 'ravi@example.org@review.buy-products.local']) {
    assert.equal(reviewerEmail(bad), null);
  }
  assert.equal(loginEmail(''), null);
});
