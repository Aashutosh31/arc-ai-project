export const STORAGE_KEY = 'arc-theme';

export function readTheme(read, key, ids, defaultId) {
  try {
    const saved = read(key);
    if (ids.includes(saved)) return saved;
  } catch {
    // Storage can be blocked in a private browsing context.
  }
  return defaultId;
}

export function markTheme(root, theme, defaultId) {
  if (theme === defaultId) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

// Vite inlines this into the document head before the style sheet or app module.
export function themeBootstrapScript(ids, defaultId) {
  return `(() => {
    const theme = (${readTheme})(key => localStorage.getItem(key), ${JSON.stringify(STORAGE_KEY)}, ${JSON.stringify(ids)}, ${JSON.stringify(defaultId)});
    (${markTheme})(document.documentElement, theme, ${JSON.stringify(defaultId)});
  })();`;
}
