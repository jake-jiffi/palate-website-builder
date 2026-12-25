// Visitor counting that waits for a yes. With no ID nothing here runs. Page views carry the path
// only: no query, no referrer and nothing typed into a form.
const KEY = 'privacy-choice';
const denied = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
const off = { allow() {}, stop: () => false, lead() {} };

/** @param {any} config @param {any} w */
export function createMeasurement(config, w = globalThis.window) {
  const { ga4Id = '', metaPixelId = '', gtmId = '', origin = '' } = config || {};
  if (!w || !origin || origin !== w.location.origin || w.location.protocol !== 'https:') return off;
  if ((gtmId && (ga4Id || metaPixelId)) || !(ga4Id || metaPixelId || gtmId) || (ga4Id && !/^G-[A-Z0-9]+$/.test(ga4Id))
    || (metaPixelId && !/^[1-9]\d+$/.test(metaPixelId)) || (gtmId && !/^GTM-[A-Z0-9]+$/.test(gtmId))) return off;
  const page = { page_location: origin + w.location.pathname, page_title: w.location.pathname, page_referrer: '' };
  let running = false, stopped = false, counted = false;
  const load = src => { const script = w.document.createElement('script'); script.async = true; script.referrerPolicy = 'no-referrer'; script.src = src; w.document.head.append(script); };
  function allow() {
    // Leave a tag somebody else already put on the page alone, or visits are counted twice.
    if (running || stopped || w.dataLayer || w.gtag || w.fbq || w.google_tag_manager) return;
    running = true;
    if (gtmId) {
      w.dataLayer = [{ 'gtm.start': Date.now(), event: 'gtm.js' }, { event: 'site_consent', analytics: true, marketing: true }, { event: 'site_page_view', ...page }];
      load(`https://www.googletagmanager.com/gtm.js?id=${gtmId}`);
    }
    if (ga4Id) {
      w.dataLayer = [];
      w.gtag = function () { w.dataLayer.push(arguments); };
      w.gtag('consent', 'default', { ...denied, analytics_storage: 'granted' });
      w.gtag('js', new Date());
      w.gtag('config', ga4Id, { ...page, send_page_view: false, allow_google_signals: false });
      w.gtag('event', 'page_view', { ...page });
      load(`https://www.googletagmanager.com/gtag/js?id=${ga4Id}`);
    }
    if (metaPixelId) {
      const fbq = (...args) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); };
      Object.assign(fbq, { queue: [], push: fbq, loaded: true, version: '2.0' });
      w.fbq = w._fbq = fbq;
      fbq('consent', 'grant'); fbq('init', metaPixelId); fbq('track', 'PageView');
      load('https://connect.facebook.net/en_US/fbevents.js');
    }
  }
  /** True when something had started, so the page needs a reload to be rid of it. */
  function stop() {
    if (!running || stopped) return false;
    stopped = true;
    if (ga4Id) { w[`ga-disable-${ga4Id}`] = true; w.gtag('consent', 'update', { ...denied }); }
    if (metaPixelId) w.fbq('consent', 'revoke');
    if (gtmId) w.dataLayer.push({ event: 'site_consent', analytics: false, marketing: false });
    return true;
  }
  /** One accepted enquiry per page. Takes no arguments, so nothing from the form can go with it. */
  function lead() {
    if (!running || stopped || counted) return;
    counted = true;
    if (ga4Id) w.gtag('event', 'generate_lead', { ...page });
    if (metaPixelId) w.fbq('track', 'Lead');
    if (gtmId) w.dataLayer.push({ event: 'site_generate_lead', ...page });
  }
  return { allow, stop, lead };
}

/** @param {HTMLElement | null} root */
export function start(root) {
  if (!root) return;
  const w = window, measurement = createMeasurement(JSON.parse(root.dataset.measurement || '{}'), w);
  const box = /** @type {HTMLElement} */ (root.querySelector('[data-privacy]'));
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const choose = choice => {
    try { localStorage.setItem(KEY, choice); } catch { /* asked again next time */ }
    box.hidden = true;
    if (choice === 'yes') { measurement.allow(); return; }
    for (const name of document.cookie.split(';').map(part => part.split('=')[0].trim()).filter(one => /^_(?:ga|gid|gat|fbp|fbc|gcl)/.test(one)))
      for (const domain of ['', ...location.hostname.split('.').map((_, i, parts) => `;domain=.${parts.slice(i).join('.')}`)]) document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/${domain}`;
    if (measurement.stop()) location.reload();
  };
  for (const button of root.querySelectorAll('[data-privacy-choice]')) button.addEventListener('click', () => choose(/** @type {HTMLElement} */ (button).dataset.privacyChoice === 'yes' ? 'yes' : 'no'));
  root.querySelector('[data-privacy-open]')?.addEventListener('click', () => { box.hidden = false; /** @type {HTMLElement} */ (box.querySelector('button')).focus(); });
  // A form tells us it was accepted: document.dispatchEvent(new Event('site:enquiry-sent'))
  document.addEventListener('site:enquiry-sent', () => measurement.lead());
  const choice = saved() ?? (/** @type {any} */ (navigator).globalPrivacyControl ? 'no' : null);
  if (choice === 'yes') measurement.allow(); else if (choice !== 'no') box.hidden = false;
}
