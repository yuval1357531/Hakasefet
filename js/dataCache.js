// In-memory answers for page navigation ("like Instagram"): a screen that was
// already loaded opens from memory at once and is refreshed in the background.
//
// Rules that keep it safe:
// - Memory only, gone with the tab. Nothing is written to the device.
// - Answers are served ONLY while a screen is opening (beginServe..endServe,
//   driven by dashboard.js). Every button and form still reads live data.
// - A save to a table refreshes that table's stored answers straight away.
// - Anything that depends on the clock (streak state, the daily wheel lock)
//   and the single-session check are never stored.

const entries = new Map(); // key -> { url, init, table, data, pending, dirty, seq }
const CACHED_RPC = /\/rpc\/(hk_locked_lessons|hk_vault_top|hk_lesson_rating)(\?|$)/;
const NEUTRAL_RPC = /\/rpc\/(burn_sync|burn_master_set|set_active_session_id|get_streak_state)(\?|$)/;
const NEVER = /\/rest\/v1\/(daily_wheel_spins|login_streaks|profiles\?[^#]*active_session_id)/;
const KEEP_HEADERS = ['content-type', 'content-range'];

let serving = false;
let served = new Set();
let tokenGetter = null;

export function setTokenGetter(fn) { tokenGetter = fn; }
export function clearDataCache() { entries.clear(); served.clear(); }

const tableOf = (url) => (url.match(/\/rest\/v1\/([^?/]+)/) || [])[1] || '';

function toResponse(d) {
  return new Response(d.text, { status: d.status, headers: d.headers });
}

// One real request for an entry. Only the newest request may store its answer.
function load(e, { background = false } = {}) {
  const seq = (e.seq = (e.seq || 0) + 1);
  const run = (async () => {
    const init = { ...e.init, headers: new Headers(e.init.headers) };
    if (background && tokenGetter) {
      const token = await tokenGetter();
      if (token) init.headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(e.url, init);
    const text = await res.text();
    const headers = {};
    KEEP_HEADERS.forEach((h) => { const v = res.headers.get(h); if (v) headers[h] = v; });
    const d = { text, status: res.status, headers };
    if (seq === e.seq) {
      if (res.ok) { e.data = d; e.dirty = false; e.at = Date.now(); } else if (!background || res.status < 500) { e.data = null; }
    }
    return d;
  })();
  e.pending = run;
  const done = () => { if (e.pending === run) e.pending = null; };
  run.then(done, done);
  return run;
}

function refreshAfterWrite(url, isRpc) {
  if (isRpc) {
    if (!NEUTRAL_RPC.test(url)) entries.clear();
    return;
  }
  const table = tableOf(url);
  entries.forEach((e) => {
    // what a student may open can depend on other tables; lesson visits
    // (progress) are the one frequent save that never changes it
    if (e.table !== table && !(e.table === 'rpc' && table !== 'progress')) return;
    e.dirty = true;
    load(e, { background: true }).catch(() => {});
  });
}

export async function cachedFetch(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url || String(input);
  if (typeof input !== 'string' && input.method) return fetch(input, init);
  if (!url.includes('/rest/v1/')) return fetch(input, init);
  const method = (init.method || 'GET').toUpperCase();
  const isRpc = url.includes('/rest/v1/rpc/');
  const readable = isRpc ? CACHED_RPC.test(url) : method === 'GET';

  if (!readable) {
    const res = await fetch(input, init);
    if (method !== 'HEAD' && res.ok) refreshAfterWrite(url, isRpc);
    return res;
  }
  if (NEVER.test(url)) return fetch(input, init);

  const key = `${url} ${new Headers(init.headers).get('accept') || ''} ${init.body || ''}`;
  let e = entries.get(key);
  if (!e) {
    e = { url, table: isRpc ? 'rpc' : tableOf(url) };
    entries.set(key, e);
  }
  e.init = { method, headers: init.headers, body: init.body };
  if (serving) {
    if (e.data && !e.dirty) { served.add(e); return toResponse(e.data); }
    if (e.pending) {
      const d = await e.pending.catch(() => null);
      if (d && d.status < 400) return toResponse(d);
    }
  }
  return toResponse(await load(e));
}

export function beginServe() { serving = true; served = new Set(); }
export function endServe() { serving = false; }

// Re-asks for everything the last screen took from memory. Resolves true when
// something really changed since.
export async function revalidateServed() {
  // an answer that is only seconds old is not asked for again
  const list = [...served].filter((e) => e.table === 'profiles' || !(Date.now() - e.at < 5000));
  served = new Set();
  const changes = await Promise.all(
    list.map(async (e) => {
      const before = e.data && e.data.text;
      try { await load(e, { background: true }); } catch (err) { return false; }
      return !!e.data && e.data.text !== before;
    })
  );
  return changes.some(Boolean);
}
