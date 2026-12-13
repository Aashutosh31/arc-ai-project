import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { getComposerState } from '../src/lib/composerState.js';
import { appLinks, isAppRoute } from '../src/constants/seoLinks.js';
import { themeBootstrapScript } from '../src/theme/bootstrap.js';
import { applyTheme, getStoredTheme, themeIds } from '../src/utils/theme.js';
import { themeGroups, getThemeMeta } from '../src/theme/themes.js';

const entries = {
  Auth: 'pages/AuthPage',
  Dashboard: 'pages/DashboardPage',
  Settings: 'components/SettingsModal',
  Tools: 'components/ToolsPanel',
  Features: 'pages/Features',
  Architecture: 'pages/Architecture',
  Memory: 'pages/RAGMemory',
  Research: 'pages/WebResearch',
  Automation: 'pages/Automation',
  About: 'pages/About',
};
const contexts = { Socket: 'SocketContext', Workspace: 'WorkspaceProvider', Chat: 'ChatProvider', Execution: 'ExecutionProvider', Approval: 'ApprovalProvider' };
const contents = [
  ...Object.entries(entries).map(([name, path]) => `export { default as ${name} } from './${path}.jsx';`),
  ...Object.entries(contexts).map(([family, symbol]) => `export { ${symbol} } from './contexts/${family}Context.jsx';`),
].join('\n');
const bundle = await build({
  stdin: { contents, resolveDir: fileURLToPath(new URL('../src/', import.meta.url)) },
  bundle: true, format: 'cjs', platform: 'node', packages: 'external',
  define: { 'import.meta.env': '{"DEV":false}' }, write: false,
});
const moduleFixture = { exports: {} };
const require = createRequire(import.meta.url);
const load = (id) => {
  const exports = require(id);
  // Match Vite's ESM interop for the styled-components CommonJS entry.
  return id === 'styled-components' ? Object.assign(exports.default, exports) : exports;
};
Function('require', 'module', 'exports', bundle.outputFiles[0].text)(load, moduleFixture, moduleFixture.exports);
const ui = moduleFixture.exports;
const h = React.createElement;
const route = (path, child) => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [path] }, child));
const withProviders = (state, child) => h(ui.SocketContext.Provider, {
  value: { ...state, authInfo: { ready: true, authType: 'user', userId: 'preview-user' } },
}, h(ui.WorkspaceProvider, null, h(ui.ChatProvider, null,
  h(ui.ExecutionProvider, null, h(ui.ApprovalProvider, null, child)))));

const storage = new Map();
const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
const marker = () => ({
  theme: null,
  setAttribute(name, theme) { assert.equal(name, 'data-theme'); this.theme = theme; },
  removeAttribute(name) { assert.equal(name, 'data-theme'); this.theme = null; },
});
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });
try {
  assert.deepEqual(themeGroups().map(group => [group.name, group.themes.length]), [['Everyday', 4], ['Expressive', 5]]);
  const css = readFileSync(new URL('../src/styles/arc.css', import.meta.url), 'utf8');
  const colors = new Map([...css.matchAll(/@plugin "daisyui\/theme"\s*\{\s*name: "([^"]+)";([^}]+)\}/g)]
    .map(([, id, body]) => [id, new Map([...body.matchAll(/(--[\w-]+):\s*(#[\da-f]{6});/gi)].map(([, name, color]) => [name, color]))]));
  const lum = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255)
    .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  for (const id of themeIds()) {
    globalThis.document = { documentElement: marker() };
    assert.equal(applyTheme(id), id);
    for (const path of ['/login', '/register']) {
      const markup = route(path, h(ui.Auth, { isRegister: path === '/register' }));
      assert.match(markup, /Continue with Google/);
      assert.match(markup, /Continue as guest/);
      assert.match(markup, /autocomplete="email"/i);
    }
    for (const [path, Component] of [
      ['/features', ui.Features], ['/architecture', ui.Architecture], ['/features/rag-memory', ui.Memory],
      ['/features/web-research', ui.Research], ['/features/automation', ui.Automation], ['/about', ui.About],
    ]) {
      const markup = route(path, h(Component));
      assert.match(markup, /href="\/dashboard"/);
      assert.match(markup, /href="\/register"/);
      assert.doesNotMatch(markup, /localhost:5173/);
      assert.match(markup, /aria-current="page"/);
      const repoUrl = 'https://github.com/Aashutosh31/arc-ai-project';
      const sourceCta = markup.match(/<a [^>]*href="([^"]+)"[^>]*>View source on GitHub<\/a>/);
      assert.equal(sourceCta?.[1], repoUrl, `${path} source CTA`);
      if (path === '/features') {
        const toolSource = markup.match(/<a [^>]*href="([^"]+)"[^>]*>Open source /);
        assert.equal(toolSource?.[1], repoUrl, 'Features tool result source');
      }
    }
    const online = { isConnected: true, connectionState: 'online' };
    assert.match(route('/dashboard', withProviders(online, h(ui.Dashboard))), /aria-label="Message input"/);
    const settings = route('/dashboard', withProviders(online, h(ui.Settings, {
      isOpen: true, initialSection: 'appearance', onClose() {},
    })));
    assert.ok(settings.includes('Everyday') && settings.includes('Expressive'));
    assert.ok(settings.includes(`data-theme="${id}"`));
    assert.equal((settings.match(/aria-pressed="true"/g) || []).length, 1);
    assert.match(route('/dashboard', withProviders(online, h(ui.Tools, { isOpen: true, onClose() {} }))), /Tools/);

    assert.equal(getStoredTheme(), id, 'navigation preserves the selected theme');
    const reloaded = { documentElement: marker() };
    runInNewContext(themeBootstrapScript(themeIds(), 'default'), { document: reloaded, localStorage });
    assert.equal(reloaded.documentElement.theme, id === 'default' ? null : id);
    const tokens = colors.get(id);
    assert.deepEqual(getThemeMeta(id).preview,
      ['--color-primary', '--color-secondary', '--color-base-100'].map(key => tokens.get(key)));
    for (const surface of ['--color-base-100', '--color-base-200', '--color-base-300']) {
      for (const ink of ['--color-base-content', '--arc-muted', '--arc-subtle', '--color-primary', '--color-success', '--color-warning', '--color-error']) {
        assert.ok(ratio(tokens.get(ink), tokens.get(surface)) >= 4.5, `${id}: ${ink} on ${surface}`);
      }
    }
    assert.ok(ratio(tokens.get('--color-primary'), tokens.get('--color-primary-content')) >= 4.5, id);
    assert.ok(ratio(tokens.get('--arc-field'), tokens.get('--color-base-200')) >= 3, id);
  }
  const invalid = { documentElement: marker() };
  invalid.documentElement.theme = 'unknown';
  runInNewContext(themeBootstrapScript(themeIds(), 'default'), {
    document: invalid, localStorage: { getItem: () => 'unknown' },
  });
  assert.equal(invalid.documentElement.theme, null);
  console.log('PASS all nine themes across auth, public routes, chat, Settings, Tools, persistence, and token contrast');

  assert.deepEqual(appLinks(), { live: '/dashboard', signup: '/register' });
  assert.deepEqual(appLinks('https://app.example.com/', 'https://preview.example.com'), {
    live: 'https://app.example.com/dashboard', signup: 'https://app.example.com/register',
  });
  assert.equal(appLinks('https://preview.example.com/', 'https://preview.example.com').live, '/dashboard');
  assert.equal(appLinks('http://localhost:5173', 'https://preview.example.com').live, '/dashboard');
  assert.equal(appLinks('http://localhost:5173', 'http://localhost:8080').live, 'http://localhost:5173/dashboard');
  assert.equal(isAppRoute('/dashboard'), true);
  assert.equal(isAppRoute('//other.example.com/dashboard'), false);

  for (const connectionState of ['connecting', 'offline']) {
    const state = getComposerState({ isConnected: false, connectionState, isProcessing: true, hasDraft: true });
    assert.deepEqual([state.activity, state.canStop, state.canSend, state.canEdit], [null, false, false, true]);
    const markup = route('/dashboard', withProviders({ isConnected: false, connectionState }, h(ui.Dashboard)));
    assert.match(markup, connectionState === 'offline' ? /Offline. You can keep drafting/ : /Connecting…/);
    assert.doesNotMatch(markup, />Stop<|>Reconnect</);
  }
  const generating = getComposerState({ isConnected: true, isStreaming: true, hasDraft: true });
  assert.deepEqual([generating.activity, generating.canStop, generating.canSend], ['Generating', true, false]);
  assert.equal(getComposerState({ isConnected: true, hasDraft: true }).canSend, true);
  console.log('PASS app links, offline drafting, and cancellable generation');
} finally {
  delete globalThis.document;
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
}
