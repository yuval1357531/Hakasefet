// תצוגת נטפליקס של הפורטל: פילם לכל נושא. השיעור שבפוקוס מוגדל בתוך
// "זכוכית" על הפילם. הפילם מאחור זז כל הזמן, פילם אחד ימינה והבא שמאלה,
// וכשהשיעור הבא נבלע כולו מאחורי הזכוכית הוא נכנס בה חלק עד המרכז.
// הקובץ הזה מקבל רשימות שיעורים מוכנות ורק מצייר ומניע אותן; מאיפה
// השיעורים מגיעים ומי רואה אותם נקבע ב-vaultSection.js.

const PITCH = 85; // one frame on the strip
const LENS = 153; // the same frame inside the lens
const CENTER = 120.5; // lens centre, from the film's left edge
const FRAME_MS = 5200; // the strip's steady pace: one frame
// Inside one frame's travel: at 0.6 the next lesson is exactly all behind the
// lens ((LENS - PITCH) / 2 from its centre); from there it slides in.
const SLIDE_AT = 0.6;
const SLIDE_LEN = 0.3;
const PLATES = ['230,110,130', '235,125,75', '225,165,80', '235,180,90', '110,190,215', '225,120,125', '245,195,95', '130,170,245', '120,215,190', '165,135,235'];

const mod = (a, n) => ((a % n) + n) % n;
const esc = (v) =>
  String(v || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Five lessons of this student's own: fixed for the week, new ones every
// Sunday, unwatched first. Derived from user + week + lesson, so nothing is
// stored; marking one as watched only swaps that one.
export function weeklyPicks(userId, pool, watchedIds, count = 5, now = new Date()) {
  const localDay = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 864e5);
  const week = Math.floor((localDay + 4) / 7);
  const score = (id) => {
    let h = 2166136261;
    for (const c of `${userId}:${week}:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  };
  return [...pool]
    .sort((a, b) => watchedIds.has(a.id) - watchedIds.has(b.id) || score(a.id) - score(b.id))
    .slice(0, count);
}

function frameHTML(lesson, split, plate) {
  const lock = lesson.locked ? '<span class="vf-lock" aria-hidden="true">❄</span>' : '';
  if (lesson.thumbUrl) {
    return `<span class="vf-sq"><img src="${esc(lesson.thumbUrl)}" alt="" decoding="async" draggable="false">${lock}</span>`;
  }
  const n = (split(lesson.title).num.match(/\d+/) || [])[0];
  const word = n || String(lesson.title || '').trim().split(/[\s-]+/)[0];
  return `<span class="vf-sq is-plate" style="--k:${plate}"><b class="${n ? '' : word.length > 7 ? 'is-word is-long' : 'is-word'}">${esc(word)}</b>${lock}</span>`;
}

// films: [{ key, name, lessons }] or [{ key, tabs: [{ key, name, lessons }] }]
export function vaultFilmsHTML(films) {
  return `<div class="vault-films">${films
    .map(
      (f) => `
      <section class="vf ${f.tabs ? 'is-top' : ''}" data-film="${esc(f.key)}">
        <div class="vf-stage" tabindex="0" role="group" aria-roledescription="פילם שיעורים" aria-label="${esc(f.name || 'טופ השיעורים')}">
          <div class="vf-side"><div class="vf-track"></div></div>
          <div class="vf-lens"><div class="vf-track"></div></div>
        </div>
        <div class="vf-name">${
          f.tabs
            ? f.tabs.map((t) => `<button type="button" data-tab="${esc(t.key)}" aria-pressed="false">${esc(t.name)}</button>`).join('')
            : `<h3>${esc(f.name)}</h3>`
        }</div>
        <a class="vf-cap"></a>
      </section>`
    )
    .join('')}</div>`;
}

// state lives with the caller, so a repaint (or coming back from a lesson)
// keeps the same order and the same frame in focus.
export function mountVaultFilms(root, { films, state, split, hrefFor, onLocked }) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reels = [...root.querySelectorAll('.vf')].map((el, i) => reel(el, films[i], PLATES[mod(i - 1, PLATES.length)], i));
  let live = null;
  let ticking = 0;
  let loop = 0;
  let last = 0;

  function reel(el, film, plate, index) {
    const dir = index % 2 ? -1 : 1; // 1: the film runs to the right, lessons enter from the left
    const stage = el.querySelector('.vf-stage');
    const side = el.querySelector('.vf-side');
    const lens = el.querySelector('.vf-lens');
    const capEl = el.querySelector('.vf-cap');
    const tracks = [side.firstElementChild, lens.firstElementChild];
    const color = film.tabs ? '120,185,255' : plate;
    let list = [];
    let pad = 0;
    let key = '';
    let pos = 0; // the strip behind
    let off = 0; // how far the lens is ahead of it (or behind it)
    let cur = -1;
    let drag = false;
    let move = null; // a glide after a touch: { from, to, off, ms, t0 }
    let pace = 1; // 0..1, eases back to full speed after a touch
    let built = false;

    const put = (track, pitch, centre, at) => {
      track.style.transform = `translate3d(${centre - pitch / 2 - (list.length + pad - at) * pitch}px,0,0)`;
    };
    function draw() {
      pos = mod(pos, list.length);
      state.pos[key] = pos;
      put(tracks[0], PITCH, CENTER, pos);
      put(tracks[1], LENS, LENS / 2, pos + off);
      const i = mod(Math.round(pos + off), list.length);
      if (i === cur) return;
      cur = i;
      const lesson = list[i];
      const { num, name } = split(lesson.title);
      const size = name.length > 105 ? ' is-long is-xlong' : name.length > 56 ? ' is-long' : '';
      capEl.href = lesson.locked ? '#' : hrefFor(lesson);
      capEl.innerHTML = `<span class="vf-cap-in">${num ? `<span class="vf-num">${esc(num)}</span>` : ''}<span class="vf-title${size}">${esc(name)}</span></span>`;
    }
    function load(source) {
      move = null;
      key = source.key;
      // the strip is drawn right to left, so a film that runs to the left is
      // laid out backwards: either way the lessons come in their own order
      list = dir > 0 || !source.lessons.length ? [...source.lessons] : [source.lessons[0], ...source.lessons.slice(1).reverse()];
      cur = -1;
      off = 0;
      pos = state.pos[key];
      // neighbouring films never change lesson at the same moment
      if (pos === undefined) pos = still || list.length < 2 ? 0 : dir * ((index * 0.23) % 0.5);
      pad = Math.ceil(side.offsetWidth / PITCH) + 1;
      const cells = [];
      for (let i = list.length + pad; i >= -pad; i--) cells.push(frameHTML(list[mod(i, list.length)], split, color));
      const html = cells.map((c) => `<div class="vf-frame">${c}</div>`).join('');
      tracks.forEach((t) => (t.innerHTML = html));
      if (!still && list.length > 1) follow();
      draw();
      run();
    }
    // Where the lens stands while the strip drifts: on its lesson, until the
    // next one is all behind the glass.
    function follow() {
      const t = dir * pos;
      const n = Math.floor(t);
      const p = Math.max(0, Math.min(1, (t - n - SLIDE_AT) / SLIDE_LEN));
      off = dir * (n + p * p * p * (p * (6 * p - 15) + 10)) - pos;
    }
    function glide(to, ms) {
      move = { from: pos, to, off, ms: still ? 1 : ms, t0: performance.now() };
      run();
    }
    // One step of this film; false when it has nothing left to do.
    function tick(now, dt) {
      if (!built || drag || !list.length) return false;
      if (move) {
        const p = Math.max(0, Math.min(1, (now - move.t0) / move.ms));
        const e = 1 - Math.pow(1 - p, 4);
        pos = move.from + (move.to - move.from) * e;
        off = move.off * (1 - e);
        if (p === 1) {
          move = null;
          pace = 0;
        }
        draw();
        return true;
      }
      if (still || list.length < 2 || !api.seen) return false;
      pace = Math.min(1, pace + dt / 900);
      pos += (dir * dt * pace) / FRAME_MS;
      follow();
      draw();
      return true;
    }
    function enter() {
      const lesson = list[cur];
      if (lesson.locked) {
        onLocked(lesson);
        return;
      }
      state.returnTo = film.key;
      openDoor(lens.querySelectorAll('.vf-sq')[list.length + pad - Math.round(pos + off)] || lens, lesson, color);
    }

    let x = 0;
    let x0 = 0;
    let y0 = 0;
    let v = 0;
    let lastT = 0;
    let pos0 = 0;
    stage.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      move = null;
      drag = true;
      pos0 = pos;
      x = x0 = e.clientX;
      y0 = e.clientY;
      v = 0;
      lastT = e.timeStamp;
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - x;
      if (Math.abs(e.clientX - x0) > 6 && !stage.hasPointerCapture(e.pointerId)) {
        try {
          stage.setPointerCapture(e.pointerId);
        } catch (err) {
          /* the pointer is already gone */
        }
      }
      v = (0.7 * dx) / Math.max(1, e.timeStamp - lastT) + 0.3 * v;
      x = e.clientX;
      lastT = e.timeStamp;
      pos += dx / 130;
      draw();
    });
    const release = (e) => {
      if (!drag) return;
      drag = false;
      const tap = Math.abs(e.clientX - x0) < 7;
      if (tap && (e.type !== 'pointerup' || Math.abs(e.clientY - y0) >= 7)) {
        // the page was scrolled over the film: it just goes on from where it was
        pos = pos0;
        run();
        return;
      }
      if (tap) {
        const d = side.getBoundingClientRect().left + CENTER - e.clientX;
        pos = pos0;
        if (Math.abs(d) < LENS / 2) {
          draw();
          run();
          enter();
        } else {
          glide(Math.round(pos + d / PITCH), 650);
        }
        return;
      }
      if (e.timeStamp - lastT > 90) v = 0;
      glide(Math.round(pos + off + Math.max(-4, Math.min(4, v * 2))), 750);
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('pointerleave', (e) => {
      if (drag && !stage.hasPointerCapture(e.pointerId)) release(e);
    });
    stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') glide(Math.round(pos + off) - 1, 500);
      else if (e.key === 'ArrowLeft') glide(Math.round(pos + off) + 1, 500);
      else if (e.key === 'Enter') enter();
      else return;
      e.preventDefault();
    });
    capEl.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      enter();
    });

    const tabs = [...el.querySelectorAll('[data-tab]')];
    function choose(tabKey) {
      const tab = film.tabs.find((t) => t.key === tabKey) || film.tabs[0];
      state.tab = tab.key;
      tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab.key)));
      load(tab);
    }
    tabs.forEach((b) =>
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-pressed') === 'true') return;
        choose(b.dataset.tab);
        if (!still) [stage, capEl].forEach((n) => n.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' }));
      })
    );

    const api = {
      el,
      stage,
      seen: false,
      tick,
      build() {
        if (built) return;
        built = true;
        if (film.tabs) choose(state.tab);
        else load(film);
      },
      setLive(on) {
        el.classList.toggle('is-live', on);
      },
    };
    return api;
  }

  // The lesson's own picture grows out of the lens into the page; it stays
  // until the lesson page has replaced the portal, then fades away.
  function openDoor(from, lesson, color) {
    const go = () => {
      window.location.hash = hrefFor(lesson).replace(/^#/, '');
    };
    if (still) {
      go();
      return;
    }
    const r = from.getBoundingClientRect();
    const size = Math.min(window.innerWidth, 560);
    const door = document.createElement('div');
    door.className = 'vf-door';
    door.innerHTML = `<div class="vf-door-pic">${frameHTML(lesson, split, color)}</div>`;
    document.body.append(door);
    const pic = door.firstElementChild;
    pic.style.width = pic.style.height = `${size}px`;
    pic.style.left = `${(window.innerWidth - size) / 2}px`;
    const dx = r.left - (window.innerWidth - size) / 2;
    pic.animate(
      [{ transform: `translate(${dx}px,${r.top}px) scale(${r.width / size})` }, { transform: 'translate(0,0) scale(1)' }],
      { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
    );
    door.animate([{ backgroundColor: 'rgba(4,6,11,0)' }, { backgroundColor: 'rgba(4,6,11,1)' }], { duration: 380, fill: 'both' });
    setTimeout(go, 360);
    const t0 = performance.now();
    const leave = setInterval(() => {
      if (root.isConnected && performance.now() - t0 < 3500) return;
      clearInterval(leave);
      door.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'both' }).finished.finally(() => door.remove());
    }, 80);
  }

  // One clock for all the films; it stops when none of them is on screen.
  function run() {
    if (loop) return;
    last = performance.now();
    loop = requestAnimationFrame(beat);
  }
  function beat(now) {
    loop = 0;
    if (!root.isConnected) return;
    const dt = Math.max(0, Math.min(50, now - last));
    last = now;
    let busy = false;
    reels.forEach((r) => {
      if (r.tick(now, dt)) busy = true;
    });
    if (busy && !loop) loop = requestAnimationFrame(beat);
  }

  // Every film on screen moves; only the one in front of the viewer is lit.
  function pick() {
    ticking = 0;
    if (!root.isConnected) {
      document.removeEventListener('scroll', onScroll, true);
      return;
    }
    let best = null;
    let bestD = Infinity;
    reels.forEach((r) => {
      const b = r.stage.getBoundingClientRect();
      if (b.bottom < 40 || b.top > window.innerHeight - 40) return;
      const d = Math.abs(b.top + b.height / 2 - window.innerHeight * 0.45);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    });
    if (best === live) return;
    const prev = live;
    live = best;
    if (prev) prev.setLive(false);
    if (best) best.setLive(true);
  }
  function onScroll() {
    if (!ticking) ticking = requestAnimationFrame(pick);
  }

  // Frames (and their images) are only created when a film comes near.
  const near = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        near.unobserve(e.target);
        reels.find((r) => r.el === e.target).build();
      }),
    { rootMargin: '500px 0px' }
  );
  reels.forEach((r) => near.observe(r.el));
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const r = reels.find((x) => x.stage === e.target);
      r.seen = e.isIntersecting;
      r.el.classList.toggle('is-moving', e.isIntersecting);
    });
    run();
  });
  reels.forEach((r) => seen.observe(r.stage));
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });

  if (state.returnTo) {
    const back = reels.find((r) => r.el.dataset.film === state.returnTo);
    state.returnTo = null;
    if (back) requestAnimationFrame(() => back.el.scrollIntoView({ block: 'center' }));
  }
  requestAnimationFrame(pick);
}
