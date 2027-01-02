// Dashboard shell entry point: guards the page, builds the sidebar from
// sections.config.js filtered by the current user's permissions, and
// mounts the hash router into #content.

import { SECTIONS } from './sections.config.js';
import { auth } from './auth.js';
import { renderRoute } from './router.js';
import { contentStore } from './data/contentStore.js';
import { initGlobalLoader, withGlobalLoader, isHeavyRoute } from './loader.js';
import { initHelpTips, helpTipHTML, isHelpDismissed } from './helpTip.js';
import { initStreakWarning } from './streakWarning.js';
import { initFocusMode } from './focusMode.js';
import { beginServe, endServe, revalidateServed } from './dataCache.js';
import { preloadVaultHome, preloadVaultLesson } from './pages/vaultSection.js';
import { studentPageHTML } from './pages/personalArea.js';

// Minimal "?" help layer (see helpTip.js) -- one global listener for every
// tip on every page, installed once here regardless of which section is
// currently mounted.
initHelpTips();

// Top-level await -- native ES module feature, no bundler needed.
const session = await auth.requireSession();
if (session) init(session);
// The streak counts lever pulls (decided by the server); here only the red
// "about to run out" note, on whatever page the student lands.
if (session && session.role !== 'admin') initStreakWarning();
// Ambient background music (see ambientMusic.js). Loaded dynamically so a
// problem with it can never stop the dashboard itself from starting.
if (session) import('./ambientMusic.js').then((m) => m.initAmbientMusic(session)).catch(() => {});

// Single-active-session enforcement (see auth.js) -- every signed-in
// account, students included: a still-open tab keeps its sessionStorage
// cache for its whole lifetime, so it never re-hits requireSession()'s own
// check on its own -- this periodic poll is what actually catches "a newer
// login happened somewhere else, on this same account" while this tab
// just sits here. 25s is frequent enough to feel immediate without
// hammering the DB.
if (session) {
  setInterval(() => { auth.pollActiveSession(); }, 25000);
}

async function init(session) {
  const sidebar = document.getElementById('sidebar');
  const sidebarNav = document.getElementById('sidebarNav');
  const content = document.getElementById('content');
  initFocusMode(content);
  const appMain = document.querySelector('.app-main');
  const userName = document.getElementById('userName');
  const userRole = document.getElementById('userRole');
  const userAvatar = document.getElementById('userAvatar');
  const overlay = document.getElementById('sidebarOverlay');
  const sidebarPeek = document.getElementById('sidebarPeek');
  const sidebarPeekHelp = document.getElementById('sidebarPeekHelp');
  if (sidebarPeekHelp) {
    sidebarPeekHelp.dataset.helpText =
      'זה התפריט הראשי של הכספת. מכאן מנווטים בין האזור האישי, פורטל התוכן, הקורסים והכלים. שים לב: לא כל הסקשנים פעילים לכולם; חלקם ייפתחו לפי הרשאות או בהמשך.';
  }
  const logoutBtn = document.getElementById('logoutBtn');
  const modeToggleBtn = document.getElementById('modeToggleBtn');
  const modeToggleIcon = document.getElementById('modeToggleIcon');
  const modeToggleLabel = document.getElementById('modeToggleLabel');
  const personalGreeting = document.getElementById('personalGreeting');

  initGlobalLoader();

  // The master's own name shows as the "ג'אוריוס" persona everywhere in
  // the dashboard chrome, instead of the real account name -- students
  // still see their own real names, unaffected.
  const displayName = session.role === 'admin' ? "ג'אוריוס" : session.fullName || session.username || 'משתמש';
  userName.textContent = displayName;
  userRole.textContent = session.role === 'admin' ? 'מאסטר המערכת' : 'משתמש';
  userAvatar.textContent = displayName.charAt(0).toUpperCase();
  personalGreeting.textContent = 'איזור אישי';

  // alwaysVisibleLocked sections (currently just ליווי אישי) always show
  // in the sidebar regardless of permission -- the section itself gates
  // real content behind a "locked" placeholder (see
  // personalGuidanceSection.js / router.js's carve-out for this one id).
  const visibleSections = SECTIONS.filter(
    (s) => session.role === 'admin' || session.permissions[s.id] || s.alwaysVisibleLocked
  );

  // "What's new" nudge on ליווי אישי: a +1 badge and a short note until this
  // user opens that section once (remembered per account on this device).
  const PG_NEW_KEY = `vault_pg_new_seen_${session.id}`;
  function pgNewSeen() {
    try { return localStorage.getItem(PG_NEW_KEY) === '1'; } catch (e) { return false; }
  }
  function markPgNewSeen() {
    try { localStorage.setItem(PG_NEW_KEY, '1'); } catch (e) { /* just shows again */ }
    sidebar.querySelectorAll('.nav-new-badge, .nav-new-note').forEach((el) => el.remove());
  }

  function navItemHTML(id, label, icon) {
    // Only for users WITHOUT access -- they are the ones whose section changed.
    const news = id === 'personalGuidance' && session.role !== 'admin' && !session.permissions.personalGuidance && !pgNewSeen()
      ? '<span class="nav-new-badge" aria-hidden="true">1</span><span class="nav-new-note">עבר שינוי קל, שימו לב</span>'
      : '';
    return `<a class="nav-item" data-id="${id}" href="#/${id}">
      <span class="nav-label">${label}</span>${news}
    </a>`;
  }

  // Section labels can be renamed inline (edit mode) via contentStore's
  // `sections` table -- blend that over the static config so a rename shows
  // up here too, not just on the pages that display it directly.
  async function buildNav() {
    const records = await contentStore.sections.getAll();
    const titleById = new Map(records.map((r) => [r.id, r.title]));
    sidebarNav.innerHTML = visibleSections
      .map((s) => navItemHTML(s.id, titleById.get(s.id) || s.label, s.icon))
      .join('');
  }

  await buildNav();

  // Master-only mode toggle: switch between full edit access and browsing
  // the site exactly as a regular user would, without logging out. Real
  // permissions never change -- only which UI/routes are reachable.
  if (session.role === 'admin') {
    modeToggleBtn.hidden = false;

    function renderModeToggle() {
      const editMode = auth.isEditMode();
      modeToggleBtn.classList.toggle('is-edit', editMode);
      modeToggleBtn.classList.toggle('is-user', !editMode);
      modeToggleIcon.textContent = editMode ? '✎' : '👁';
      modeToggleLabel.textContent = editMode ? 'לחץ לכיבוי עריכה' : 'לחץ למצב עריכה';
      modeToggleBtn.title = editMode ? 'לחיצה לכיבוי מצב עריכה' : 'לחיצה למעבר למצב עריכה';
    }

    renderModeToggle();

    modeToggleBtn.addEventListener('click', async () => {
      const switchingToUserMode = auth.isEditMode();
      auth.setViewMode(switchingToUserMode ? 'user' : 'edit');
      renderModeToggle();
      if (switchingToUserMode && window.location.hash.startsWith('#/admin')) {
        window.location.hash = '#/';
      } else {
        await handleRoute();
      }
    });
  }

  function setActive(activeId) {
    sidebar.querySelectorAll('.nav-item').forEach((el) => {
      const isActive = el.dataset.id === activeId;
      el.classList.toggle('active', isActive);
      el.classList.toggle('active-section-diamond', isActive);
    });
    // Lets dashboard.css re-tint a whole section's wall/glow/borders via
    // the existing hue-rotate hooks (see --wall-hue-shift, --content-hue-
    // shift) -- purely a CSS scoping attribute, no new theme mechanism.
    appMain.dataset.activeSection = activeId || '';
    // Same attribute mirrored onto <body> so the sidebar brand chrome
    // (outside .app-main) can also react to the active section.
    document.body.dataset.activeSection = activeId || '';
  }

  function isMobile() {
    return window.innerWidth <= 900;
  }

  // The diamond's own true aspect ratio (see .active-section-diamond in
  // dashboard.css). The active row fills its width with the diamond, so
  // its rendered width and the diamond's are effectively the same; the
  // ratio is kept as a safety net in case the row's box ever differs.
  const DIAMOND_RATIO = 640 / 170;

  // Mobile + sidebar closed: a sliver of the active section's own diamond
  // peeks in from the right edge, at the same height that diamond sits at
  // when the sidebar is open, and doubles as the open button. Its position
  // is read straight from the real active nav-item's rendered box
  // (getBoundingClientRect), so it stays accurate even while the sidebar
  // itself is translated off-screen, since that transform only shifts X.
  // Personal page, mobile, sidebar closed: a bouncing arrow beside the
  // peek says "לחץ לפתיחת תפריט", with a small "הבנתי". Each "הבנתי" tap is
  // counted on this device (per account); after the 2nd it never returns.
  // A tap hides it for the rest of this page load only, and so does simply
  // opening the menu (the visitor clearly got it) -- neither of those
  // counts toward the two.
  const SIDEBAR_HINT_KEY = `vault_sidebar_hint_acks_${session.id}`;
  const SIDEBAR_HINT_MAX_ACKS = 2;
  let sidebarHintDoneThisLoad = false;
  function sidebarHintAcks() {
    try {
      return parseInt(localStorage.getItem(SIDEBAR_HINT_KEY), 10) || 0;
    } catch (e) {
      return 0;
    }
  }
  const sidebarHint = document.createElement('div');
  sidebarHint.className = 'sidebar-hint';
  sidebarHint.hidden = true;
  sidebarHint.innerHTML = `
    <div class="sidebar-hint-inner">
      <svg class="sidebar-hint-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>
      <div class="sidebar-hint-body">
        <span class="sidebar-hint-text">לחץ לפתיחת תפריט</span>
        <button type="button" class="sidebar-hint-ok">הבנתי</button>
      </div>
    </div>`;
  document.body.appendChild(sidebarHint);
  sidebarHint.querySelector('.sidebar-hint-ok').addEventListener('click', () => {
    try {
      localStorage.setItem(SIDEBAR_HINT_KEY, String(sidebarHintAcks() + 1));
    } catch (e) {
      /* best-effort -- worst case it shows again next load */
    }
    sidebarHintDoneThisLoad = true;
    sidebarHint.hidden = true;
  });

  function updatePeek() {
    if (!isMobile() || document.body.classList.contains('sidebar-open')) {
      sidebarPeek.hidden = true;
      sidebarHint.hidden = true;
      if (sidebarPeekHelp) sidebarPeekHelp.hidden = true;
      return;
    }
    const activeItem = sidebar.querySelector('.nav-item.active');
    if (!activeItem) {
      sidebarPeek.hidden = true;
      sidebarHint.hidden = true;
      if (sidebarPeekHelp) sidebarPeekHelp.hidden = true;
      return;
    }
    const rect = activeItem.getBoundingClientRect();
    const diamondHeight = rect.height;
    const diamondWidth = diamondHeight * DIAMOND_RATIO;
    const visible = Math.max(18, Math.round(diamondWidth * 0.13));
    sidebarPeek.style.top = `${Math.round(rect.top)}px`;
    sidebarPeek.style.width = `${Math.round(diamondWidth)}px`;
    sidebarPeek.style.height = `${Math.round(diamondHeight)}px`;
    sidebarPeek.style.right = `${-(Math.round(diamondWidth) - visible)}px`;
    sidebarPeek.hidden = false;

    if (
      document.body.dataset.activeSection === 'me' &&
      !sidebarHintDoneThisLoad &&
      sidebarHintAcks() < SIDEBAR_HINT_MAX_ACKS
    ) {
      sidebarHint.style.top = `${Math.round(rect.top + diamondHeight / 2)}px`;
      sidebarHint.style.right = `${visible + 10}px`;
      sidebarHint.hidden = false;
    } else {
      sidebarHint.hidden = true;
    }

    // Floats just above-left of the visible sliver -- close enough to read
    // as "about that", never overlapping the diamond itself or blocking the
    // tap target. Skipped entirely (not just hidden) once dismissed, per
    // helpTipHTML's own convention elsewhere.
    if (sidebarPeekHelp) {
      if (isHelpDismissed('sidebar-menu')) {
        sidebarPeekHelp.hidden = true;
      } else {
        sidebarPeekHelp.style.top = `${Math.round(rect.top - 22)}px`;
        sidebarPeekHelp.style.right = '6px';
        sidebarPeekHelp.hidden = false;
      }
    }
  }

  function openSidebar() {
    // Opening the menu = the arrow did its job; no re-show on close.
    if (isMobile()) sidebarHintDoneThisLoad = true;
    document.body.classList.add('sidebar-open');
    updatePeek();
  }

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    updatePeek();
  }

  // `renderRoute` resolves permissions/lesson lookups over the network
  // before the target page's own mount function ever runs -- the two
  // lines below give instant feedback the moment a click/hashchange
  // fires, entirely from information already known client-side (the hash
  // itself): the sidebar highlight jumps to the clicked section right
  // away, and the sidebar closes on mobile right away. `setActive` runs
  // again once the real route resolves, correcting anything the
  // optimistic guess got wrong (e.g. access denied) -- it was never the
  // sole source of truth.
  //
  // The shared loader (js/loader.js) is deliberately NOT wired to every
  // navigation -- most of the app is already fast/responsive without it.
  // It's only wrapped around routes isHeavyRoute() flags as genuinely
  // heavy (today: opening a lesson, which loads its video/embed + full
  // data set); every other route (section homes, personal area, admin
  // tools, ...) navigates exactly as before, no loader involved at all.
  function activeIdFromHash(hash) {
    const first = (hash || '').replace(/^#\/?/, '').split('/').filter(Boolean)[0];
    return first || 'me';
  }

  // Replays the soft screen-enter (see .page-enter in dashboard.css) for
  // each route swap. The class is dropped again right after, so later
  // in-page re-renders (lesson pages repaint often) never re-trigger it.
  let pageEnterTimer = null;
  function playPageEnter() {
    clearTimeout(pageEnterTimer);
    content.classList.remove('page-enter');
    void content.offsetWidth;
    content.classList.add('page-enter');
    pageEnterTimer = setTimeout(() => content.classList.remove('page-enter'), 400);
  }

  // --- Instant screens (see js/dataCache.js) ---------------------------
  // While a screen opens, its reads are answered from memory when possible;
  // then the same reads run again quietly, and only if something changed --
  // and the user hasn't touched the page yet -- the screen is repainted.
  let navId = 0;
  let settledId = 0;
  let currentHash = null;
  let touched = false;
  let serveTimer = null;
  const scrollByScreen = new Map();
  // The page scrolls on <body> here, on the window in some browsers.
  const getScroll = () => Math.max(window.scrollY, document.body.scrollTop);
  const setScroll = (y) => { window.scrollTo(0, y); document.body.scrollTop = y; };
  const isScreenHome = (hash) => hash.replace(/^#\/?/, '').split('/').filter(Boolean).length <= 1;
  const touch = () => { touched = true; clearTimeout(serveTimer); endServe(); };
  ['pointerdown', 'keydown', 'wheel', 'input'].forEach((t) =>
    window.addEventListener(t, touch, { capture: true, passive: true })
  );

  // Which side the new screen glides in from: the menu order, right to left.
  function enterSide(from, to) {
    if (from === null || !isScreenHome(from) || !isScreenHome(to)) return '';
    const order = ['me', ...visibleSections.map((s) => s.id)];
    const a = order.indexOf(activeIdFromHash(from));
    const b = order.indexOf(activeIdFromHash(to));
    if (a === -1 || b === -1 || a === b) return '';
    return b > a ? 'next' : 'prev';
  }

  async function refreshInBackground(id, hash) {
    const changed = await revalidateServed().catch(() => false);
    if (!changed || id !== navId) return;
    if (hash.split('/').includes('lesson')) {
      window.dispatchEvent(new Event('hk:fresh')); // never repaint a lesson: its video may be playing
      return;
    }
    if (touched || content.querySelector('[class*="overlay"]:not([hidden])')) return;
    const y = getScroll();
    beginServe();
    try { await renderRoute(content, hash); } finally { endServe(); }
    if (id === navId) setScroll(y);
  }

  // The next likely screen is read ahead, once, when the phone is idle.
  let warmed = false;
  function warmUp() {
    if (warmed || (navigator.connection && navigator.connection.saveData)) return;
    warmed = true;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
    setTimeout(() => idle(() => {
      const active = activeIdFromHash(window.location.hash);
      if (active !== 'vault' && auth.hasAccess('vault')) preloadVaultHome(session).catch(() => {});
      if (active !== 'me' && session.role !== 'admin') studentPageHTML(session, {}).catch(() => {});
    }), 1200);
  }

  async function handleRoute() {
    const id = ++navId;
    const from = currentHash;
    if (from !== null && isScreenHome(from)) scrollByScreen.set(activeIdFromHash(from), getScroll());
    touched = false;
    // Lesson view: freezes the shell's decorative animations (see
    // body.lesson-view in dashboard.css); cleared on any other route.
    document.body.classList.toggle('lesson-view', window.location.hash.split('/').includes('lesson'));
    // Everywhere except the personal page the shell's looping decoration is
    // frozen too (body.calm-shell), so long scrolling never heats the phone.
    document.body.classList.toggle('calm-shell', !['', 'me'].includes(window.location.hash.replace(/^#\/?/, '').split('/')[0]));
    setActive(activeIdFromHash(window.location.hash));
    if (activeIdFromHash(window.location.hash) === 'personalGuidance') markPgNewSeen();
    if (isMobile()) closeSidebar();
    const hash = window.location.hash;
    currentHash = hash;
    clearTimeout(serveTimer);
    beginServe();
    const tapped = hash.match(/^#\/vault\/lesson\/([^/]+)$/);
    if (tapped && auth.hasAccess('vault')) preloadVaultLesson(session, tapped[1]).catch(() => {});
    let result;
    try {
      result = isHeavyRoute(hash)
        ? await withGlobalLoader(() => renderRoute(content, hash))
        : await renderRoute(content, hash);
    } catch (err) {
      endServe();
      throw err;
    }
    if (id !== navId) {
      // A slower, older tap finished after a newer one: put the newer back.
      if (settledId === navId) handleRoute();
      return;
    }
    settledId = id;
    setActive(result.activeId);
    content.dataset.enter = enterSide(from, hash);
    playPageEnter();
    if (from !== hash) setScroll((from !== null && isScreenHome(hash) && scrollByScreen.get(activeIdFromHash(hash))) || 0);
    // Small pieces that load right after the screen may still come from memory.
    serveTimer = setTimeout(() => {
      endServe();
      refreshInBackground(id, hash);
    }, 700);
    warmUp();
    // Refreshes nav labels (a section title may have just been renamed
    // in edit mode) in the background -- never blocks the click-to-
    // content responsiveness above on a second network round trip.
    buildNav().then(() => setActive(result.activeId));
    updatePeek();
  }

  window.addEventListener('hashchange', handleRoute);
  handleRoute();

  sidebarPeek.addEventListener('click', openSidebar);
  overlay.addEventListener('click', closeSidebar);
  window.addEventListener('resize', () => {
    if (!isMobile()) openSidebar();
    updatePeek();
  });

  if (!isMobile()) openSidebar();

  logoutBtn.addEventListener('click', async () => {
    await auth.logout();
    window.location.href = 'login.html';
  });
}
