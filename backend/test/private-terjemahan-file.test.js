import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { resolvePrivateHasilPath } from '../src/utils/private-terjemahan-file.js';

const privateRoot = path.resolve('private_uploads', 'terjemahan-hasil');

afterEach(() => {
  mock.restoreAll();
});

test('resolves an existing file inside the private translation results folder', () => {
  const filePath = path.join(privateRoot, 'order-12', 'hasil.pdf');
  mock.method(fs, 'existsSync', () => true);

  assert.equal(resolvePrivateHasilPath(filePath), filePath);
});

test('rejects empty paths, the root folder, and paths outside the private folder', () => {
  mock.method(fs, 'existsSync', () => true);

  assert.equal(resolvePrivateHasilPath(''), null);
  assert.equal(resolvePrivateHasilPath(null), null);
  assert.equal(resolvePrivateHasilPath(privateRoot), null);
  assert.equal(resolvePrivateHasilPath(path.resolve('public', 'hasil.pdf')), null);
});

test('rejects a private path when the file does not exist', () => {
  const filePath = path.join(privateRoot, 'missing.pdf');
  mock.method(fs, 'existsSync', () => false);

  assert.equal(resolvePrivateHasilPath(filePath), null);
});
