'use strict';
// The same ad and tracker list the Android app uses (apps/webview-apps/AdBlock.java.in). A request to a listed domain,
// or any subdomain of it, is cancelled before it leaves the PC.
const HOSTS = new Set(require('./adblock-hosts.json'));

function listed(u) {
  const host = (u.hostname || '').toLowerCase();
  if (!host) return false;
  const path = u.pathname || '';
  const slash = path.indexOf('/', 1);
  const first = slash > 0 ? path.slice(0, slash) : path;
  for (let h = host; h.indexOf('.') > 0; h = h.slice(h.indexOf('.') + 1)) {
    if (HOSTS.has(h) || HOSTS.has(h + first)) return true;
  }
  return false;
}

// Hides the empty boxes that blocked ads leave behind. Only well-known ad containers, so pages don't break.
const COSMETIC = 'ins.adsbygoogle,.adsbygoogle,[id^="google_ads_iframe"],[id^="div-gpt-ad"],[data-google-query-id],' +
  'iframe[src*="doubleclick.net"],iframe[src*="googlesyndication"],iframe[id^="google_ads"],.trc_rbox_container,.OUTBRAIN,' +
  '[id^="taboola-"],.taboola,[class*="mgid"],[id^="mgid"],amp-ad,amp-embed[type="taboola"],.ad-slot,.ad-banner,.adbanner,' +
  '.advertisement,.advert,[aria-label="Advertisement"],[data-ad-slot],[data-adunit],[id^="ad-container"],.dfp-ad,.gpt-ad' +
  '{display:none!important;height:0!important;min-height:0!important}';

module.exports = { listed, COSMETIC, HOSTS };
