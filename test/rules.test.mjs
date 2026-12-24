import assert from 'node:assert/strict';
import test from 'node:test';
import { judge } from '../rules.mjs';

const level = (kind, target, more = {}, touched) => judge({ kind, target, ...more }, touched).level;

test('look at this', () => {
  assert.equal(level('edit', 'shop/checkoutPage.tsx'), 'look');
  assert.equal(level('edit', 'shop/cart.py', { changed: 'total -= coupon.value' }), 'look');
  assert.equal(level('read', 'src/auth/login.ts'), 'look');
  assert.equal(level('edit', '.env.local'), 'look');
  assert.equal(level('edit', '.github/workflows/ci.yml'), 'look');
  assert.equal(level('run', 'rm -rf data'), 'look');
  assert.equal(level('run', 'git push origin main'), 'look');
  assert.equal(level('run', 'npm test', { failed: true }), 'look');
});
test('a changed test is only strange when the code did not change', () => {
  assert.equal(level('edit', 'tests/test_cart.py'), 'look');
  assert.equal(level('edit', 'tests/test_cart.py', {}, true), '');
});
test('can skip', () => {
  for (const f of ['package-lock.json', 'dist/app.js', 'tests/fixtures/orders.json', 'data/prices.csv', 'README.md']) assert.equal(level('read', f), 'skip', f);
});
test('words that only look alike stay quiet', () => {
  for (const f of ['src/author.ts', 'src/taxonomy.py', 'src/tokenizer.py', 'src/app.py']) assert.equal(level('edit', f), '', f);
  assert.equal(level('run', 'git status'), ''); assert.equal(level('run', 'npm run format'), '');
});
