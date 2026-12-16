import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_THEME,
  THEMES,
  applyAppearance,
  normalizeAppearance,
  persistAppearance,
  readSavedAppearance,
} from '../src/data/appearance.js';

function makeRoot() {
  return { dataset: {} };
}

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

test('Electric Storm is the only available appearance', () => {
  assert.equal(DEFAULT_THEME, 'electric-storm');
  assert.equal(THEMES.length, 1);
  assert.equal(THEMES[0].id, DEFAULT_THEME);
});

test('all saved appearance values resolve to Electric Storm', () => {
  const previousThemes = [
    'emerald-green',
    'deep-sea-blue',
    'aurora-purple',
    'midnight-black',
    'arctic-white',
    'sunset-amber',
    'slate-grey',
    'rose-gold',
    'dark',
    'light',
    'unknown',
    undefined,
  ];

  for (const previousTheme of previousThemes) {
    assert.equal(normalizeAppearance(previousTheme), DEFAULT_THEME);
  }
});

test('Electric Storm can be applied and persisted', () => {
  const root = makeRoot();
  const storage = makeStorage();

  assert.equal(applyAppearance('emerald-green', root), DEFAULT_THEME);
  assert.equal(root.dataset.theme, DEFAULT_THEME);
  assert.equal(persistAppearance('rose-gold', storage), true);
  assert.equal(readSavedAppearance(storage), DEFAULT_THEME);
  assert.equal(storage.values.get(APPEARANCE_STORAGE_KEY), DEFAULT_THEME);
});

test('old saved preferences migrate to Electric Storm', () => {
  const storage = makeStorage({ [APPEARANCE_STORAGE_KEY]: 'arctic-white' });

  assert.equal(readSavedAppearance(storage), DEFAULT_THEME);
});

test('Electric Storm has its own complete CSS palette', () => {
  const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const themeBlock = styles.match(
    /\[data-theme="electric-storm"\]\s*\{([^}]*)\}/
  );

  assert.ok(themeBlock, 'missing Electric Storm CSS palette');

  for (const token of [
    '--background-art:',
    '--accent-color:',
    '--accent-rgb:',
    '--text-primary:',
    '--surface-bg:',
    '--ai-panel-bg:',
  ]) {
    assert.ok(themeBlock[1].includes(token), `missing ${token}`);
  }
});

test('unavailable browser storage falls back without hiding unrelated errors', () => {
  const restrictedStorage = {
    getItem() {
      const error = new Error('storage is disabled');
      error.name = 'SecurityError';
      throw error;
    },
    setItem() {
      const error = new Error('storage is disabled');
      error.name = 'SecurityError';
      throw error;
    },
  };

  assert.equal(readSavedAppearance(restrictedStorage), null);
  assert.equal(persistAppearance('electric-storm', restrictedStorage), false);
  assert.throws(
    () => readSavedAppearance({ getItem() { throw new Error('unexpected'); } }),
    /unexpected/
  );
});
