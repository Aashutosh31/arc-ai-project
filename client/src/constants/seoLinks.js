const isLoopback = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

export function appLinks(appUrl = '', currentOrigin = '') {
  let base = '';
  try {
    const configured = new URL(appUrl.trim());
    const current = currentOrigin ? new URL(currentOrigin) : null;
    if (['http:', 'https:'].includes(configured.protocol) && !configured.username &&
      !configured.password && configured.origin !== current?.origin &&
      (!isLoopback(configured.hostname) || !current || isLoopback(current.hostname))) {
      base = configured.origin + configured.pathname.replace(/\/+$/, '');
    }
  } catch {
    // Missing or malformed overrides keep navigation on the current origin.
  }
  return { live: `${base}/dashboard`, signup: `${base}/register` };
}

export const isAppRoute = (href) => href.startsWith('/') && !href.startsWith('//');

export const LINKS = {
  ...appLinks(import.meta.env?.VITE_APP_URL, globalThis.location?.origin),
  repo: 'https://github.com/Aashutosh31/arc-ai-project',
  github: 'https://github.com/Aashutosh31',
  linkedin: 'https://www.linkedin.com/in/aashutosh-bairagi-559aa530b/',
  x: 'https://x.com/Aashutosh_dev31',
  youtube: 'https://www.youtube.com/watch?v=jt7q8v5KsrU',
};
