// Fare Quest deal alerts: scans deal feeds for watched routes and sends Web Push notifications.
// Runs in GitHub Actions. Config comes from the FAREQUEST_CONFIG secret (copied from the app).
import webpush from 'web-push';
import fs from 'node:fs';
import crypto from 'node:crypto';

const VAPID_PUBLIC_KEY = 'BDuUVK-jxSR2z0mUmzwg4XhlAQP5c3stf2K8u_gnyQITVCOlvfht-EtxZWHEmETwcZ6uf5eat2RbSSlGoPFuGVM';
const SEEN_FILE = new URL('./seen.json', import.meta.url);
const MAX_PER_RUN = 6;
const FIRST_RUN_WINDOW_MS = 3 * 864e5;

export const ALIASES = {
  'New York': ['New York', 'NYC', 'JFK', 'EWR', 'LGA', 'Newark'],
  'Washington DC': ['Washington', 'DCA', 'IAD', 'BWI'],
  'Los Angeles': ['Los Angeles', 'LAX'],
  'San Francisco': ['San Francisco', 'SFO', 'Bay Area', 'Oakland', 'San Jose'],
  'Chicago': ['Chicago', 'ORD', 'MDW'],
  'Dallas': ['Dallas', 'DFW', 'Fort Worth'],
  'London': ['London', 'LHR', 'LGW', 'STN'],
  'Paris': ['Paris', 'CDG', 'ORY'],
  'Tokyo': ['Tokyo', 'HND', 'NRT', 'Japan'],
  'Osaka': ['Osaka', 'KIX', 'Japan'],
  'Rome': ['Rome', 'FCO', 'Italy'],
  'Milan': ['Milan', 'MXP', 'Italy'],
  'Seoul': ['Seoul', 'ICN', 'Korea'],
  'Sao Paulo': ['Sao Paulo', 'São Paulo', 'GRU'],
  'Rio de Janeiro': ['Rio de Janeiro', 'Rio', 'GIG'],
  'Bogota': ['Bogota', 'Bogotá', 'BOG'],
  'Cancun': ['Cancun', 'Cancún', 'CUN'],
  'Mexico City': ['Mexico City', 'MEX'],
  'Bali': ['Bali', 'Denpasar', 'DPS'],
  'Reykjavik': ['Reykjavik', 'Iceland', 'KEF'],
  'Toronto': ['Toronto', 'YYZ'],
  'Montreal': ['Montreal', 'YUL'],
};

const words = (name, code) => {
  const list = ALIASES[name] ? [...ALIASES[name]] : [name];
  if (code && /^[A-Z]{3}$/.test(code)) list.push(code);
  return [...new Set(list.filter(Boolean))];
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hit = (text, terms) => terms.some((t) => (/^[A-Z]{3}$/.test(t)
  ? new RegExp(`\\b${t}\\b`).test(text)
  : new RegExp(`\\b${esc(t)}\\b`, 'i').test(text)));

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }[e]))
  .replace(/\s+/g, ' ')
  .trim();

export function parseFeed(xml, source) {
  const items = [];
  for (const block of xml.match(/<item[\s>][\s\S]*?<\/item>/g) || []) {
    const tag = (n) => { const m = block.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)); return m ? decode(m[1]) : ''; };
    const title = tag('title');
    const link = tag('link') || tag('guid');
    if (!title || !link) continue;
    const date = Date.parse(tag('pubDate')) || Date.now();
    items.push({ source, title, link, text: `${title} ${tag('description')}`.slice(0, 2000), date });
  }
  return items;
}

export const prices = (text) => [...text.matchAll(/\$\s?(\d{2,5}(?:,\d{3})?)(?!\d)/g)].map((m) => +m[1].replace(/,/g, ''));

export function matches(item, w) {
  if (!hit(item.text, words(w.to, w.toCode))) return false;
  if (w.from && !hit(item.text, words(w.from, w.fromCode))) return false;
  const p = prices(item.title).concat(prices(item.text)).filter((n) => n >= 20);
  if (w.max && p.length && Math.min(...p) > w.max) return false;
  return true;
}

async function get(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; FareQuestAlerts/1.0)', accept: 'application/rss+xml, application/xml, text/xml' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(timer); }
}

async function main() {
  let cfg;
  try { cfg = JSON.parse(process.env.FAREQUEST_CONFIG || 'null'); } catch { cfg = null; }
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!cfg || !priv) {
    console.log('Not set up yet: add the FAREQUEST_CONFIG and VAPID_PRIVATE_KEY repository secrets. Nothing to do.');
    return;
  }
  webpush.setVapidDetails('https://github.com/JasonLikezPoopz/BONUS-STAGE', VAPID_PUBLIC_KEY, priv);
  const subs = cfg.subs || [];
  const watches = cfg.watches || [];
  if (!subs.length) { console.log('No device subscriptions in FAREQUEST_CONFIG. Turn on notifications in the app and copy the setup again.'); return; }

  let dead = 0;
  const send = async (payload) => {
    for (const s of subs) {
      try { await webpush.sendNotification(s, JSON.stringify(payload), { TTL: 86400 }); }
      catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { dead++; console.log('A device subscription has expired. Turn notifications on again in the app and re-copy the setup.'); }
        else console.log('Push failed:', e.statusCode || '', e.body || e.message);
      }
    }
  };

  if (process.env.TEST === 'true') {
    await send({ title: 'Fare Quest test ✈', body: `Alerts are working. Watching ${watches.length} route${watches.length === 1 ? '' : 's'}.`, url: './' });
    console.log('Sent test notification.');
    return;
  }
  if (!watches.length) { console.log('No watched routes yet.'); return; }

  const feeds = [
    ['Secret Flying', 'https://www.secretflying.com/feed/'],
    ['The Flight Deal', 'https://www.theflightdeal.com/feed/'],
    ['Slickdeals', 'https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1&q=flight'],
    ...[...new Set(watches.map((w) => w.to))].map((to) => ['Slickdeals', `https://slickdeals.net/newsearch.php?searcharea=deals&searchin=first&rss=1&q=${encodeURIComponent(`${to} flight`)}`]),
  ];
  const items = [];
  for (const [name, url] of feeds) {
    try { const got = parseFeed(await get(url), name); items.push(...got); console.log(`${name}: ${got.length} items`); }
    catch (e) { console.log(`${name}: skipped (${e.message})`); }
  }

  let seen = { ids: {} };
  try { seen = JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8')); } catch {}
  const firstRun = !Object.keys(seen.ids || {}).length;
  const now = Date.now();
  for (const [k, ts] of Object.entries(seen.ids)) if (now - ts > 45 * 864e5) delete seen.ids[k];

  const hits = [];
  for (const it of items.sort((a, b) => b.date - a.date)) {
    const id = crypto.createHash('sha1').update(it.link).digest('hex').slice(0, 16);
    if (seen.ids[id]) continue;
    seen.ids[id] = now;
    if (firstRun && now - it.date > FIRST_RUN_WINDOW_MS) continue;
    const w = watches.find((x) => matches(it, x));
    if (w) hits.push({ it, w });
  }
  for (const { it, w } of hits.slice(0, MAX_PER_RUN)) {
    await send({ title: `✈ Deal: ${w.from ? `${w.from} → ` : ''}${w.to}`, body: `${it.title} (${it.source})`.slice(0, 180), url: it.link });
    console.log('Alerted:', it.title);
  }
  if (hits.length > MAX_PER_RUN) await send({ title: 'Fare Quest', body: `${hits.length - MAX_PER_RUN} more matching deals. Open Slickdeals or Secret Flying to see them.`, url: './' });
  console.log(`${items.length} feed items, ${hits.length} new matches.${dead ? ` ${dead} expired subscription(s).` : ''}`);
  fs.writeFileSync(SEEN_FILE, JSON.stringify(seen));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
