import assert from 'node:assert/strict';
import test from 'node:test';
import { windowNamed } from './popOutWindows.ts';

test('a pop-out is found by its name, and never mistaken for the app’s window once closed', () => {
  const app = { name: '' };
  const markups = { name: 'redcolumn-markups' };
  const view = { name: 'redcolumn-document-view' };
  assert.equal(windowNamed(undefined, app, [markups, view]), app);
  assert.equal(windowNamed('redcolumn-document-view', app, [markups, view]), view);
  assert.equal(windowNamed('redcolumn-document-view', app, [markups]), undefined);
});
