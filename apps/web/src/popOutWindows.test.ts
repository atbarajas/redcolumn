import assert from 'node:assert/strict';
import test from 'node:test';
import { focusedWindow } from './popOutWindows.ts';

const win = (focused: boolean) => ({ document: { hasFocus: () => focused } });

test('a pop-out counts only while it has the focus', () => {
  const app = win(false);
  const front = win(true);
  assert.equal(focusedWindow(app, [win(false), front]), front);
  assert.equal(focusedWindow(app, [win(false)]), app);
  assert.equal(focusedWindow(app, []), app);
});
