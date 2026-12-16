export const APPEARANCE_STORAGE_KEY = 'paychase-theme';
export const DEFAULT_THEME = 'electric-storm';

export const THEMES = Object.freeze([
  {
    id: 'electric-storm',
    name: 'PayChase Emerald',
    mode: 'dark',
    description: 'A premium dark workspace with emerald-green lighting and glass surfaces.',
  },
]);

export function normalizeAppearance() {
  return DEFAULT_THEME;
}

export function getTheme() {
  return THEMES[0];
}

export function applyAppearance(theme, root) {
  root.dataset.theme = DEFAULT_THEME;
  return DEFAULT_THEME;
}

export function readSavedAppearance(storage) {
  try {
    const saved = (storage || globalThis.localStorage).getItem(APPEARANCE_STORAGE_KEY);
    if (saved == null) return null;
    return normalizeAppearance(saved);
  } catch (error) {
    if (error?.name === 'SecurityError') return null;
    throw error;
  }
}

export function persistAppearance(theme, storage) {
  try {
    (storage || globalThis.localStorage).setItem(
      APPEARANCE_STORAGE_KEY,
      DEFAULT_THEME
    );
    return true;
  } catch (error) {
    if (error?.name === 'SecurityError') return false;
    throw error;
  }
}
