// The personal page: a real routed page (mounted from router.js at '#/' and
// '#/me', the default landing spot after login) rather than a sidebar
// panel.
//
// Students see: "תיק אישי" (a notebook -- their own free-written entries,
// notebookStore.js, blended with PERSONAL messages the master sent them),
// a small "לוח מודעות ועדכונים" button (broadcasts only -- opens a
// popup, badge = unseen count), and a small "צידה לדרך + הכלים שלי"
// button (opens a popup showing journalStore.js saves). A resume-lesson
// reminder shows as a thin, full-width "continue watching" banner when
// relevant.
//
// The master sees a tiny stats line, a compose panel to post an
// announcement to one student (-> that student's notebook) or everyone
// (-> everyone's board), and a management list of what's been sent (with
// delete).

import { progressStore } from '../data/progressStore.js';
import { focusStore } from '../data/focusStore.js';
import { commentsStore } from '../data/commentsStore.js';
import { usersStore } from '../data/usersStore.js';
import { vaultStore } from '../data/vaultStore.js';
import { freedomStore } from '../data/freedomStore.js';
import { personalGuidanceStore } from '../data/personalGuidanceStore.js';
import { journalStore } from '../data/journalStore.js';
import { notebookStore } from '../data/notebookStore.js';
import { trailMediaHTML, trailTextHTML, trailMediaKind, wireTrailExpand } from '../insightsTicker.js';
import { accordionHTML, wireAccordions } from '../adminAccordion.js';
import {
  dailyWheelHTML,
  dailyWheelTimerHTML,
  mountDailyWheel,
  dailyWheelManagerHTML,
  wireDailyWheelManager,
  dailyWheelSentencesModalHTML,
  wireDailyWheelSentencesModal,
} from '../dailyWheel.js';
import { dailyWheelStore } from '../data/dailyWheelStore.js';
import { loginEventsStore, computeSecurityAlerts } from '../data/loginEventsStore.js';
import { masterLoginAlertsStore } from '../data/masterLoginAlertsStore.js';
import { deviceAlertsStore } from '../data/deviceAlertsStore.js';
import { helpTipHTML } from '../helpTip.js';
import { auth } from '../auth.js';
import { streakStore } from '../data/streakStore.js';
import { chargeCardHTML, mountChargeDays } from '../chargeDays.js';
import { showFirstHints } from '../firstHints.js';
import {
  streakButtonHTML,
  leverHTML,
  fireHTML,
  igniteFlame,
  masterFireHTML,
  wireMasterFire,
  wakeFires,
  streakModalHTML,
  mountStreak,
  streakRewardsManagerHTML,
  wireStreakRewardsManager,
} from '../streak.js';

const RESUME_DISMISS_KEY = 'vault_resume_dismissed_lesson';
const BOARD_SEEN_KEY_PREFIX = 'personal_board_seen_';
const WHEEL_HINT_KEY_PREFIX = 'vault_wheel_hint_acks_';
const WHEEL_HINT_MAX_ACKS = 2;

// The master's student-view preview: the nil UUID -- syntactically valid,
// guaranteed to match no real profiles row, so every store call comes back
// empty and nothing real is ever read or written for it.
const DEMO_SESSION = {
  id: '00000000-0000-0000-0000-000000000000',
  fullName: 'יובל',
  username: 'demo',
  role: 'user',
  permissions: {},
};
// Fixed numbers so the master can see the road with a streak "in progress".
// The master's student preview starts on day 1; every pull of the lever adds a day.
const DEMO_STREAK = { currentStreak: 1, bestStreak: 1, lastDay: null };

function wheelHintAcks(session) {
  try {
    return parseInt(localStorage.getItem(WHEEL_HINT_KEY_PREFIX + session.id), 10) || 0;
  } catch (e) {
    return 0;
  }
}

function bumpWheelHintAcks(session) {
  try {
    localStorage.setItem(WHEEL_HINT_KEY_PREFIX + session.id, String(wheelHintAcks(session) + 1));
  } catch (e) {
    /* best-effort -- worst case it shows again next load */
  }
}

function boardSeenAt(session) {
  return localStorage.getItem(BOARD_SEEN_KEY_PREFIX + session.id);
}

// Newest item the board last showed: a phone whose clock runs behind must
// still count everything on the board as seen.
let boardNewest = 0;
function markBoardSeen(session) {
  localStorage.setItem(BOARD_SEEN_KEY_PREFIX + session.id, new Date(Math.max(Date.now(), boardNewest)).toISOString());
}

// "12 בנובמבר, 14:32" -- compact, diary-style timestamp for a single entry.
function formatEntryTime(iso) {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long' });
  const timePart = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} · ${timePart}`;
}

// "יום שלישי, 12 בנובמבר" -- the notebook's own small top-corner date, like
// today's page in a real notebook.
function todayLabel() {
  return new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return String(value || '').replace(/"/g, '&quot;');
}

export function firstName(name) {
  return (name || 'משתמש').trim().split(/\s+/)[0];
}

async function loadAccessibleLessons(session) {
  const canVault = session.role === 'admin' || session.permissions.vault;
  const canFreedom = session.role === 'admin' || session.permissions.survivalToFreedom;
  const canPersonalGuidance = session.role === 'admin' || session.permissions.personalGuidance;
  const [vaultLessons, freedomLessons, pgLessons] = await Promise.all([
    canVault ? vaultStore.lessons.getActive() : Promise.resolve([]),
    canFreedom ? freedomStore.lessons.getActive() : Promise.resolve([]),
    canPersonalGuidance ? personalGuidanceStore.lessons.getActive() : Promise.resolve([]),
  ]);
  const lessons = [];
  vaultLessons.forEach((l) => lessons.push({ id: l.id, title: l.title, sectionId: 'vault' }));
  freedomLessons.forEach((l) => lessons.push({ id: l.id, title: l.title, sectionId: 'survivalToFreedom' }));
  pgLessons.forEach((l) => lessons.push({ id: l.id, title: l.title, sectionId: 'personalGuidance' }));
  return lessons;
}

// Only the "pick up where you left off" reminder -- deliberately NOT a
// progress dashboard (X/Y lessons completed etc.): there is no real video
// player wired in yet, so there's no actual watched-percentage/position
// to show (see progressStore.js's own note on this) -- a "continue
// watching" CARD, not a percentage bar. Full page width, but very low
// height (a thin banner, not a block that costs vertical space), sitting
// between the board button and the notebook. Returns { html: '' } when
// there's no relevant lesson to resume, so the caller never renders an
// empty banner.
async function resumeBannerHTML(session) {
  const [lessons, progress] = await Promise.all([loadAccessibleLessons(session), progressStore.getForUser(session.id)]);
  const byLessonId = new Map(progress.map((p) => [p.lessonId, p]));

  // The last lesson left unfinished -- the vault first (that is where people
  // actually stop mid-way); other sections only when no vault lesson is open.
  const latest = (pool) => {
    let best = null;
    for (const l of pool) {
      const p = byLessonId.get(l.id);
      if (p && !p.isCompleted && p.lastWatchedAt) {
        if (!best || new Date(p.lastWatchedAt) > new Date(best.progress.lastWatchedAt)) best = { lesson: l, progress: p };
      }
    }
    return best;
  };
  const resume = latest(lessons.filter((l) => l.sectionId === 'vault')) || latest(lessons);

  const dismissedId = sessionStorage.getItem(RESUME_DISMISS_KEY);
  const showResume = resume && resume.lesson.id !== dismissedId;
  if (!showResume) return { html: '', resumeLessonId: null };

  return {
    html: `
    <div class="personal-resume-banner personal-resume-tile" data-section="${resume.lesson.sectionId}">
      <a class="personal-resume-main" href="#/${resume.lesson.sectionId}/lesson/${resume.lesson.id}" id="resumeContinueLink">
        <span class="personal-resume-thumb" aria-hidden="true">▶</span>
        <span class="personal-resume-text">
          <span class="personal-resume-label">המשך צפייה</span>
          <span class="personal-resume-title">${escapeHtml(resume.lesson.title)}</span>
        </span>
      </a>
      <button type="button" class="personal-resume-dismiss" id="resumeDismissBtn" aria-label="לא עכשיו" title="לא עכשיו">✕</button>
    </div>`,
    resumeLessonId: resume.lesson.id,
  };
}

// A small inline SVG (currentColor) instead of the "📎" emoji -- an emoji
// glyph carries its own baked-in colour from the OS/browser's emoji font
// (usually a flat grey/white paperclip) that CSS `color` can't touch, so
// it always read as disconnected from the crystal-blue theme even though
// the button's own text/border already were themed. Same markup/behaviour
// otherwise (still just a plain themed button).
function attachmentHTML(item) {
  if (!item.attachmentPath) return '';
  const icon = `<svg class="focus-attachment-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a5 5 0 0 1-7.07-7.07l9.19-9.19a3.5 3.5 0 0 1 4.95 4.95l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`;
  return `<button type="button" class="focus-attachment-link" data-path="${escapeAttr(item.attachmentPath)}">${icon}${escapeHtml(item.attachmentName || 'קובץ מצורף')}</button>`;
}

// One tag, unambiguous either way: gold/subtle for "הודעה לכולם" (matches
// the site's own crystal-gold accent, never shouty), neutral for a
// personal one-to-one announcement. Shown identically to the student and
// to the master's own management list, so it's always clear at a glance
// which is which.
function audienceTagHTML(item) {
  return item.broadcastId
    ? '<span class="focus-audience-tag tag-broadcast">הודעה לכולם</span>'
    : '<span class="focus-audience-tag tag-personal">הודעה אישית</span>';
}

// Renders one announcement. `forAdmin` swaps the student's actionable
// "בוצע" button for a read-only status label -- only the student
// themselves marks a task done; the master only ever observes the result.
function focusItemHTML(item, { forAdmin = false } = {}) {
  const importantClass = item.isImportant ? ' is-important' : '';
  const titleHTML = item.title ? `<span class="focus-item-title">${escapeHtml(item.title)}</span>` : '';

  if (item.type === 'pinned') {
    return `
      <div class="focus-item focus-pinned${importantClass}">
        <div class="focus-item-meta">
          ${titleHTML}
          ${audienceTagHTML(item)}
        </div>
        <p class="focus-item-text">${escapeHtml(item.text)}</p>
        ${attachmentHTML(item)}
      </div>`;
  }

  const statusHTML = forAdmin
    ? `<span class="focus-task-status ${item.status === 'done' ? 'is-done' : ''}">${item.status === 'done' ? '✓ בוצע' : 'פתוח'}</span>`
    : item.status === 'done'
      ? '<span class="focus-task-done">✓ בוצע</span>'
      : `<button type="button" class="btn-gold small focus-done-btn" data-id="${item.id}">בוצע</button>`;

  return `
    <div class="focus-item focus-task ${item.status === 'done' ? 'is-done' : ''}${importantClass}" data-id="${item.id}">
      <div class="focus-item-meta">
        ${titleHTML}
        ${audienceTagHTML(item)}
      </div>
      <p class="focus-item-text">${escapeHtml(item.text)}</p>
      ${attachmentHTML(item)}
      ${statusHTML}
    </div>`;
}

export function journalItemHTML(entry) {
  const lessonLink = entry.lessonTitle
    ? `<a class="journal-lesson-link" href="#/${entry.sectionId}/lesson/${entry.lessonId}">${escapeHtml(entry.lessonTitle)} ←</a>`
    : '';
  return `
    <div class="journal-item">
      <div class="journal-item-main">
        ${trailTextHTML(entry.highlight.text, 'journal-item-text')}
        ${lessonLink ? `<div class="journal-item-source">מהשיעור: ${lessonLink}</div>` : ''}
        <button type="button" class="trail-reveal-all-link journal-reveal-more" data-trail-reveal-all
          data-reveal-text="${escapeAttr(entry.highlight.text)}" data-reveal-desc="${escapeAttr(entry.highlight.description || '')}"
          data-reveal-media="${escapeAttr(entry.highlight.mediaUrl || '')}" data-reveal-media-kind="${escapeAttr(trailMediaKind(entry.highlight.mediaUrl || ''))}">הצג עוד</button>
      </div>
      ${trailMediaHTML(entry.highlight.mediaUrl)}
    </div>`;
}

export function wireAttachmentLinks(root) {
  root.querySelectorAll('.focus-attachment-link').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = await focusStore.getAttachmentDownloadUrl(btn.dataset.path);
      if (url) window.open(url, '_blank', 'noopener');
    });
  });
}

// --- "תיק אישי" -- the notebook: the student's own free-written entries
// blended chronologically (newest first) with PERSONAL messages from the
// master (broadcastId falsy -- see composeFormHTML's "שליחה אל" picker).
// Broadcasts ("הודעה לכולם") never appear here -- those live only in
// "לוח מודעות ועדכונים" (see boardModalHTML). Plain flowing entries, no
// per-entry card -- only a master entry gets a quiet accent so it still
// reads as "from ג'אוריוס" without breaking the notebook feel. -----------

// Two-column ruled-ledger row: time in the narrow right margin (see
// .notebook-entries::before for the continuous vertical line), the
// entry's own content to its left -- see css/dashboard.css's note on
// .notebook-entries for the full reasoning.
function notebookOwnEntryHTML(entry) {
  return `
    <div class="notebook-entry-row">
      <span class="notebook-entry-time">${formatEntryTime(entry.createdAt)}</span>
      <div class="notebook-entry-body">
        <p class="notebook-entry-text">${escapeHtml(entry.text)}</p>
      </div>
    </div>`;
}

// Reuses the existing task/status affordance (.focus-done-btn) so marking
// a personal task done from inside the notebook is wired for free by the
// same querySelectorAll wireStudentHandlers already does -- no new
// wiring needed just because the item now renders in a different spot.
function notebookMasterEntryHTML(item) {
  const titleHTML = item.title ? `<span class="notebook-entry-title">${escapeHtml(item.title)}</span>` : '';
  const statusHTML =
    item.type === 'task'
      ? item.status === 'done'
        ? '<span class="focus-task-done">✓ בוצע</span>'
        : `<button type="button" class="btn-ghost small focus-done-btn" data-id="${item.id}">בוצע</button>`
      : '';
  return `
    <div class="notebook-entry-row notebook-entry-master">
      <span class="notebook-entry-time">${formatEntryTime(item.createdAt)}</span>
      <div class="notebook-entry-body">
        <span class="notebook-entry-tag">מג'אוריוס</span>
        ${titleHTML}
        <p class="notebook-entry-text">${escapeHtml(item.text)}</p>
        ${attachmentHTML(item)}
        ${statusHTML}
      </div>
    </div>`;
}

// `focusItems` here is ALREADY filtered to personal-only (see
// studentPageHTML) -- this just merges + sorts + renders.
export function notebookEntriesHTML(ownEntries, personalFocusItems) {
  const merged = [
    ...ownEntries.map((e) => ({ ...e, kind: 'own' })),
    ...personalFocusItems.map((i) => ({ ...i, kind: 'master' })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (!merged.length) {
    return '<p class="notebook-empty">כאן יירשמו הדברים</p>';
  }
  return merged.map((item) => (item.kind === 'master' ? notebookMasterEntryHTML(item) : notebookOwnEntryHTML(item))).join('');
}

// Heading + a thin divider start the journal proper (item 13); the date
// line sits on its own right after that (right-aligned, "בצורה טבעית"),
// and "צידה לדרך + הכלים שלי" is a yellow note peeking out of a little
// slit (a hole in the page) in the heading row, over the notebook's top edge (see
// .trail-note / .trail-pocket in dashboard.css; wireTrailNote slides it out
// of the pocket before the popup opens). Its
// id/wiring (#trailToolsOpenBtn, wireStudentHandlers) are untouched, so it
// still works no matter where in the DOM it renders.
function notebookHTML(ownEntries, personalFocusItems) {
  return `
    <div class="personal-notebook-block">
      <div class="personal-notebook-header">
        <span class="personal-help-row">
          <h3 class="personal-block-title notebook-block-title">יומן אישי</h3>
          ${helpTipHTML('journal', 'זה המקום שלך לתעד תובנות, מחשבות, חוויות והבנות שעולות מהדרך. זה לא צריך להיות מושלם — המטרה היא לתפוס את עצמך בזמן אמת ולעקוב אחרי ההתפתחות שלך. היומן נשמר באזור האישי שלך; יובל יכול לראות אותו לצורך ליווי והתפתחות, תוך שמירה על דיסקרטיות מלאה.')}
        </span>
        <span class="personal-help-row trail-note-wrap">
          <span class="trail-pocket">
            <span class="trail-pocket-back" aria-hidden="true"></span>
            <span class="trail-pocket-clip"><button type="button" class="personal-trail-btn trail-note" id="trailToolsOpenBtn"><span>צידה לדרך</span><span>+ הכלים שלי</span></button></span>
            <span class="trail-pocket-front" aria-hidden="true"></span>
          </span>
          ${helpTipHTML('trail-tools', 'כאן נשמרים כלים, תרגולים ותובנות שבחרת לשמור מתוך השיעורים. זה המקום לחזור אליו כשאתה רוצה להוריד לקרקע את מה שלמדת ולהשתמש בכלים שיובל תמצת לך. חשוב: הכלים והתבניות הם עזר, לא תחליף לאינטגרציה אמיתית בחיים. המטרה שלהם היא לעזור לך לחיות את החומר — עד שלא תצטרך להישען עליהם.')}
        </span>
      </div>
      <div class="personal-notebook-divider" aria-hidden="true"></div>
      <div class="notebook-topline"><span class="notebook-date">${todayLabel()}</span></div>
      <div class="notebook-compose">
        <textarea id="notebookInput" class="notebook-textarea" rows="2" placeholder="כתוב כאן תובנה, מחשבה, חוויה או הערה..."></textarea>
        <button type="button" class="notebook-save-btn" id="notebookSaveBtn" aria-label="שמירה" title="שמירה">✓</button>
      </div>
      <div class="notebook-entries" id="notebookEntries">${notebookEntriesHTML(ownEntries, personalFocusItems)}</div>
    </div>`;
}

// --- "לוח מודעות ועדכונים" -- small button (badge = unseen broadcasts)
// that opens a popup instead of taking page width. Only broadcasts
// (item.broadcastId truthy -- "הודעה לכולם") ever show here; personal
// messages live in the notebook instead (see above). ---------------------

function personalBoardButtonHTML(unseenCount) {
  const badge = unseenCount > 0 ? `<span class="personal-badge">${unseenCount}</span>` : '';
  return `
    <span class="personal-help-row">
      <button type="button" class="personal-board-btn" id="boardOpenBtn">
        לוח מודעות ועדכונים${badge}
      </button>
      ${helpTipHTML('board', 'כאן יופיעו עדכונים חשובים מהמערכת או מיובל. חלקם כלליים לכל חברי הכספת, וחלקם אישיים ומיועדים אליך. הודעות אישיות מיובל יופיעו גם ביומן האישי שלך כדי שלא תפספס אותן. גם תגובות חדשות על שיעורים עולות לכאן, ולחיצה על תגובה פותחת את השיעור.')}
    </span>`;
}

function personalModalHTML(id, title, bodyHTML, isOpen) {
  return `
    <div class="personal-modal-overlay" id="${id}Overlay" ${isOpen ? '' : 'hidden'}>
      <div class="personal-modal-card panel-card">
        <div class="personal-modal-header">
          <h3 class="personal-block-title">${escapeHtml(title)}</h3>
          <button type="button" class="personal-modal-close" id="${id}Close" aria-label="סגירה">✕</button>
        </div>
        <div class="personal-modal-body">${bodyHTML}</div>
      </div>
    </div>`;
}

// "תגובה חדשה על שיעור X" + the comment itself; a tap opens that lesson.
function boardCommentHTML(c) {
  const title = c.lessonTitle.replace(/\s+/g, ' ').trim();
  const on = title.startsWith('שיעור') ? title : `"${title.replace(/^[-\s]+/, '')}"`;
  return `
    <a class="focus-item board-comment" href="#/vault/lesson/${escapeAttr(c.lessonId)}">
      <span class="focus-item-title">תגובה חדשה על ${escapeHtml(on)}</span>
      <p class="focus-item-text"><b>${escapeHtml(c.displayName)}:</b> ${escapeHtml(c.text)}</p>
    </a>`;
}

// What counts as new on the board: updates, and comments written by others.
function boardUnseen(session, broadcastItems, comments) {
  const seenAt = boardSeenAt(session);
  boardNewest = Math.max(0, ...[...broadcastItems, ...comments].map((i) => new Date(i.createdAt).getTime() || 0));
  return [...broadcastItems, ...comments.filter((c) => c.userId !== session.id)].filter(
    (i) => !seenAt || new Date(i.createdAt) > new Date(seenAt)
  ).length;
}

function boardModalHTML(broadcastItems, comments, isOpen) {
  const items = [
    ...broadcastItems.map((i) => ({ at: i.createdAt, html: focusItemHTML(i) })),
    ...comments.map((c) => ({ at: c.createdAt, html: boardCommentHTML(c) })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  const body = items.length
    ? `<div class="focus-list">${items.map((i) => i.html).join('')}</div>`
    : '<p class="placeholder-desc" style="margin:0;">עדיין אין הודעות.</p>';
  return personalModalHTML('board', 'לוח מודעות ועדכונים', body, isOpen);
}

// --- "דיוק יומי" -- the daily-wheel widget, relocated out of the main
// content flow and into its own left-side drawer (mirrors the main nav
// sidebar's own fixed/overlay/transform mechanism, just on the opposite
// edge and scoped to this page only -- see wireWheelDrawer below and its
// CSS). The wheel's own spin/reveal/24h-lock logic (dailyWheel.js) is
// completely untouched; only WHERE it renders changes. The closed tab
// shows the live countdown via mountDailyWheel's onLockChange hook. ------

// The daily sentence: a wheel in the page flow, between the top row and the
// journal. It is operated by the lever on the streak plaque (see
// wireWheelDrawer below); its own handle stays hidden.
function wheelTabHTML() {
  return `${dailyWheelTimerHTML()}<div class="wheel-inline">${dailyWheelHTML()}</div>`;
}

// Master: the same glass wheel as the students' daily sentence, but as a
// flowing drum through every sentence in the bank (scroll / swipe).
function wheelSentencesScrollHTML() {
  return `
    <div class="wheel-inline">
      <div class="daily-wheel master-reel" id="masterReel">
        <div class="daily-wheel-row">
          <div class="daily-wheel-glass">
            <div class="reel-drum" id="masterReelDrum" tabindex="0"></div>
          </div>
        </div>
      </div>
    </div>`;
}

function wheelDrawerHTML() {
  return '';
}

// --- "צידה לדרך + הכלים שלי" -- same popup treatment, showing what the
// student already saved from lessons (journalStore, unchanged -- just
// relocated out of the main page flow and into this popup). -------------

function trailModalHTML(journalEntries, isOpen) {
  const body = journalEntries.length
    ? `<div class="journal-list">${journalEntries.map(journalItemHTML).join('')}</div>`
    : '<p class="placeholder-desc" style="margin:0;">עדיין לא שמרת כלום. בכל שיעור, ב"צידה לדרך", אפשר לשמור תובנה או פרקטיקה לכאן.</p>';
  return personalModalHTML('trail', 'צידה לדרך + הכלים שלי', body, isOpen);
}

export async function studentPageHTML(session, { boardModalOpen, trailModalOpen, wheelDrawerOpen, forceWheelHint = false, boardSession = session }) {
  const [{ html: resumeHTML, resumeLessonId }, ownEntries, focusItems, journalEntries, recentComments] = await Promise.all([
    resumeBannerHTML(session),
    notebookStore.getForStudent(session.id),
    focusStore.getForStudent(session.id),
    journalStore.getForStudentWithContent(session.id),
    commentsStore.getRecent(),
  ]);
  const broadcastItems = focusItems.filter((i) => i.broadcastId);
  const personalItems = focusItems.filter((i) => !i.broadcastId);
  const unseenCount = boardUnseen(boardSession, broadcastItems, recentComments);

  return {
    html: `
    <div class="admin-page personal-page">
      <div class="admin-page-header personal-page-header">
        <h1 class="gold-title placeholder-title">שלום, ${escapeHtml(firstName(session.fullName || session.username))} האגדי</h1>
        <img src="assets/jaurius-mask-logo-240.png" alt="" class="personal-page-icon">
      </div>
      ${chargeCardHTML()}
      <div class="personal-topbar personal-top">
        ${personalBoardButtonHTML(unseenCount)}
        ${resumeHTML}
        ${wheelTabHTML(wheelDrawerOpen)}
        <span class="streak-wrap">${streakButtonHTML(null)}${leverHTML()}${helpTipHTML('streak', 'הרצף סופר כמה ימים ברציפות הדלקת את הידית. בכל משיכה האש גדלה והיום שלך נדלק. רצף שנשבר חוזר ל-0, אבל המתנות והיעדים שהגעת אליהם נשמרים. לחיצה על הרצף פותחת את המפה: שם רואים את הדרך, את המתנות שמחכות בדרך ואת היעד הבא. משיכת הידית שלידו מדליקה את האש ופותחת את המשפט היומי, פעם ביום. כשהידית זזה, היא מוכנה.')}</span>
      </div>
      ${notebookHTML(ownEntries, personalItems)}
    </div>
    ${boardModalHTML(broadcastItems, recentComments, boardModalOpen)}
    ${trailModalHTML(journalEntries, trailModalOpen)}
    ${streakModalHTML()}
    ${wheelDrawerHTML(wheelDrawerOpen)}`,
    resumeLessonId,
  };
}

// Small, quiet indicator line -- deliberately not a card/block, just text
// above the heading, per the "קטן, עדין, לא בלוק גדול" requirement.
function statsLineHTML(students) {
  const activeCount = students.filter((u) => u.status !== 'blocked').length;
  // Same filtering as "חברי הכספת" above (students already excludes the
  // master; not-blocked only) -- just additionally scoped to whoever's
  // permission_personal_guidance flag is on.
  const personalGuidanceCount = students.filter((u) => u.status !== 'blocked' && u.permissions.personalGuidance).length;
  return `<p class="personal-mini-stats">חברי הכספת: ${activeCount} · ליווי אישי: ${personalGuidanceCount}</p>`;
}

function composeFormHTML(students, isOpen) {
  const options = students
    .map((u) => `<option value="${escapeAttr(u.id)}">${escapeHtml(u.fullName)} — ${escapeHtml(u.username)}</option>`)
    .join('');
  return accordionHTML(
    'compose-focus',
    'ניהול ושליחת עדכונים',
    `
      <p class="muted-note admin-focus-subtitle">ריק = לוח מודעות ועדכונים לכולם · תלמיד נבחר = נכנס לתיק האישי שלו</p>
      <form id="focusComposeForm" novalidate>
        <div class="field-group">
          <label for="focusTitleInput">כותרת (אופציונלי)</label>
          <input type="text" id="focusTitleInput" placeholder="כותרת קצרה...">
        </div>
        <div class="field-group">
          <label for="focusTextInput">תוכן ההודעה</label>
          <textarea id="focusTextInput" rows="3" placeholder="מה תרצה לשלוח?"></textarea>
        </div>
        <div class="field-group">
          <label for="focusTypeSelect">סוג</label>
          <select id="focusTypeSelect">
            <option value="pinned">הודעה מוצמדת</option>
            <option value="task">משימה / יעד</option>
          </select>
        </div>
        <div class="field-group">
          <label for="focusStudentSelect">שליחה אל <span class="muted-note">(ריק = הודעה לכולם)</span></label>
          <select id="focusStudentSelect">
            <option value="">כל התלמידים</option>
            ${options}
          </select>
        </div>
        <div class="field-group">
          <label for="focusAttachmentInput">קובץ מצורף (אופציונלי)</label>
          <input type="file" id="focusAttachmentInput">
        </div>
        <label class="focus-important-toggle">
          <input type="checkbox" id="focusImportantCheckbox"> סמן כחשוב
        </label>
        <div class="error-msg" id="focusSendError" role="alert"></div>
        <div class="form-actions"><button type="submit" class="btn-gold small">שליחה</button></div>
      </form>
      <div class="admin-focus-existing" id="focusExistingList"></div>
      <button type="button" class="btn-ghost small recent-sent-open-btn" id="recentSentOpenBtn">מה נשלח לאחרונה</button>`,
    { isOpen, titleClass: 'personal-block-title', extraCardClass: 'admin-focus-block' }
  );
}

function groupSentItems(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.broadcastId || item.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return Array.from(groups.values());
}

function adminRecentRowHTML(group, studentNameById) {
  const rep = group[0];
  const doneCount = group.filter((i) => i.status === 'done').length;
  const statusLabel = rep.type === 'task' ? `${doneCount}/${group.length} בוצע` : 'הודעה מוצמדת';
  const titleHTML = rep.title ? `<span class="focus-item-title">${escapeHtml(rep.title)}</span>` : '';
  const recipientLabel = rep.broadcastId ? '' : `<span class="focus-recipient">אל: ${escapeHtml(studentNameById.get(rep.studentId) || 'תלמיד')}</span>`;
  // data-key groups every fan-out row of a broadcast under one edit/
  // delete action -- see wireRecentSentRowActions, which acts on the
  // whole group at once either way.
  return `
    <div class="focus-item ${rep.isImportant ? 'is-important' : ''}" data-key="${escapeAttr(rep.broadcastId || rep.id)}">
      <div class="focus-item-meta">
        ${titleHTML}
        ${audienceTagHTML(rep)}
        ${recipientLabel}
      </div>
      <p class="focus-item-text">${escapeHtml(rep.text)}</p>
      ${attachmentHTML(rep)}
      <div class="focus-item-footer">
        <span class="focus-task-status ${rep.type === 'task' && doneCount === group.length ? 'is-done' : ''}">${statusLabel}</span>
        <button type="button" class="btn-ghost small" data-action="edit-announcement">עריכה</button>
        <button type="button" class="btn-ghost small danger" data-action="delete-announcement">מחיקה</button>
      </div>
    </div>`;
}

// In-place edit form for one announcement group -- same field shape as
// the compose form above (title + text), pre-filled. Submitting updates
// every recipient's row at once (focusStore.updateGroup), matching how
// removeGroup already deletes a whole broadcast as one unit.
function adminRecentRowEditFormHTML(group) {
  const rep = group[0];
  return `
    <div class="focus-item" data-key="${escapeAttr(rep.broadcastId || rep.id)}">
      <form class="recent-edit-form" novalidate>
        <div class="field-group">
          <label>כותרת</label>
          <input type="text" class="recent-edit-title" value="${escapeAttr(rep.title || '')}">
        </div>
        <div class="field-group">
          <label>תוכן</label>
          <textarea class="recent-edit-text" rows="3">${escapeHtml(rep.text)}</textarea>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn-gold small">שמירה</button>
          <button type="button" class="btn-ghost small" data-action="cancel-edit-announcement">ביטול</button>
        </div>
      </form>
    </div>`;
}

function recentSentBodyHTML(items, studentNameById, editingKey) {
  const groups = groupSentItems(items).slice(0, 8);
  return groups.length
    ? `<div class="focus-list" id="recentSentList">${groups
        .map((g) => {
          const key = g[0].broadcastId || g[0].id;
          return key === editingKey ? adminRecentRowEditFormHTML(g) : adminRecentRowHTML(g, studentNameById);
        })
        .join('')}</div>`
    : '<p class="placeholder-desc" style="margin:0;">עדיין לא נשלח כאן כלום.</p>';
}

// "מה נשלח לאחרונה" -- now a small trigger row INSIDE "ניהול ושליחת
// עדכונים" (see composeFormHTML's #recentSentOpenBtn) that opens this as
// a popup, instead of a permanently-expanded card taking page space.
// Reuses the same personalModalHTML shell the student-facing board/trail
// popups already use.
function recentSentModalHTML(items, studentNameById, isOpen, editingKey) {
  return personalModalHTML('recentSent', 'מה נשלח לאחרונה', recentSentBodyHTML(items, studentNameById, editingKey), isOpen);
}

// "התראות אבטחה" -- title (right) + "הרץ בדיקת אבטחה" (left) above a thin
// full-width status strip. The strip itself is only ever a summary; a
// click (when there ARE alerts) opens the same personalModalHTML shell
// every other popup on this page already uses, listing each flagged
// student + reason. Never locks/blocks anyone -- purely informational,
// per the "רק להציג התראה למאסטר" requirement.
const MATCH_LABEL = {
  strong: 'זוהה מכשיר תואם לתלמיד',
  partial: 'נמצאה התאמה אפשרית לתלמיד',
};

// Failed-brute-force-against-master alert (see data/masterLoginAlertsStore.js
// + api/record-failed-login.js) -- never locks/blocks anyone by itself; only
// shows a "חסום משתמש" button when a likely student device was found, and
// even then only after the master explicitly confirms. `forHistory` swaps
// the "טופל" button for a plain "טופל ב-<date>" note.
function masterLoginAlertItemHTML(a, studentNameById, forHistory) {
  const studentName = a.matchedStudentId ? studentNameById.get(a.matchedStudentId) : null;
  const matchLine = a.matchedStudentId && studentName
    ? `${MATCH_LABEL[a.matchConfidence] || 'נמצאה התאמה אפשרית לתלמיד'}: ${escapeHtml(studentName)}`
    : 'לא נמצא תלמיד תואם למכשיר הזה';
  const metaParts = [
    a.deviceType ? `מכשיר: ${escapeHtml(a.deviceType)}` : '',
    a.browser ? `דפדפן: ${escapeHtml(a.browser)}` : '',
    a.os ? `מערכת הפעלה: ${escapeHtml(a.os)}` : '',
  ].filter(Boolean).join(' · ');
  const blockBtn = !forHistory && a.matchedStudentId && studentName
    ? `<button type="button" class="btn-ghost small master-alert-block-btn" data-student-id="${escapeAttr(a.matchedStudentId)}" data-student-name="${escapeAttr(studentName)}">חסום משתמש</button>`
    : '';
  const resolveControlHTML = forHistory
    ? `<span class="muted-note security-alert-resolved-note">טופל ב-${formatEntryTime(a.resolvedAt)}</span>`
    : `<button type="button" class="btn-ghost small security-alert-resolve-btn" data-resolve-kind="master" data-resolve-id="${escapeAttr(a.id)}">טופל</button>`;
  return `
    <div class="focus-item master-login-alert-item">
      <span class="focus-item-title">ניסיונות כניסה כושלים לחשבון מאסטר</span>
      <p class="focus-item-text">
        ${a.attemptCount} ניסיונות כושלים · ניסיון אחרון: ${formatEntryTime(a.lastAttemptAt)}<br>
        ${a.ip ? `IP: ${escapeHtml(a.ip)}<br>` : ''}
        ${metaParts ? `${metaParts}<br>` : ''}
        ${a.fingerprint ? `Fingerprint: ${escapeHtml(a.fingerprint)}<br>` : ''}
        ${matchLine}<br>
        סיבה: יותר מ־5 ניסיונות כושלים לחשבון מאסטר
      </p>
      <div class="focus-item-actions">
        ${blockBtn}
        ${resolveControlHTML}
      </div>
    </div>`;
}

// Persisted multi-device alert (see data/deviceAlertsStore.js +
// loginEventsStore.js's computeSecurityAlerts) -- flags a student whose
// login history shows a genuinely different physical device (not just a
// different browser on the same phone, see the fingerprint fix in
// deviceInfo.js), never blocks anyone by itself.
function deviceAlertItemHTML(a, studentNameById, forHistory) {
  const fullName = studentNameById.get(a.studentId) || 'משתמש';
  const countNote = a.occurrenceCount > 1 ? `<br>אירוע דומה זוהה ${a.occurrenceCount} פעמים` : '';
  const resolveControlHTML = forHistory
    ? `<span class="muted-note security-alert-resolved-note">טופל ב-${formatEntryTime(a.resolvedAt)}</span>`
    : `<button type="button" class="btn-ghost small security-alert-resolve-btn" data-resolve-kind="device" data-resolve-id="${escapeAttr(a.id)}">טופל</button>`;
  return `
    <div class="focus-item">
      <span class="focus-item-title">${escapeHtml(fullName)}</span>
      <p class="focus-item-text">${escapeHtml(a.reason)}${countNote}</p>
      <div class="focus-item-actions">${resolveControlHTML}</div>
    </div>`;
}

function securityAlertsHTML(deviceAlerts, masterLoginAlerts, studentNameById, isBubbleOpen) {
  const totalCount = deviceAlerts.length + masterLoginAlerts.length;
  const hasAlerts = totalCount > 0;
  // The strip is always a button now (not just when there ARE alerts) --
  // the bubble it opens is also where "היסטוריית התראות אבטחה" lives, so
  // the master needs to be able to open it even with a clean state.
  const stripHTML = hasAlerts
    ? `<button type="button" class="security-alerts-strip has-alerts" id="securityAlertsStripBtn">⚠ ${totalCount} התראות אבטחה פתוחות — לחיצה לפירוט</button>`
    : '<button type="button" class="security-alerts-strip is-clear" id="securityAlertsStripBtn">✓ אין התראות אבטחה פתוחות — לחיצה לפירוט</button>';
  const alertsListHTML = hasAlerts
    ? `<div class="focus-list">${masterLoginAlerts.map((a) => masterLoginAlertItemHTML(a, studentNameById, false)).join('')}${deviceAlerts
        .map((a) => deviceAlertItemHTML(a, studentNameById, false))
        .join('')}</div>`
    : '<p class="placeholder-desc" style="margin:0;">אין התראות אבטחה פתוחות.</p>';
  const bubbleBody = `
    ${alertsListHTML}
    <div class="security-alerts-history-trigger">
      <button type="button" class="btn-ghost small" id="securityHistoryBtn">היסטוריית התראות אבטחה</button>
    </div>`;
  return `
    <div class="security-alerts-block">
      <div class="security-alerts-header">
        <h3 class="personal-block-title">התראות אבטחה</h3>
        <button type="button" class="btn-ghost small" id="runSecurityCheckBtn">הרץ בדיקת אבטחה</button>
      </div>
      ${stripHTML}
    </div>
    ${personalModalHTML('securityAlerts', 'התראות אבטחה', bubbleBody, isBubbleOpen)}`;
}

// "היסטוריית התראות אבטחה" -- every alert the master already marked
// "טופל", from both kinds, newest-resolved first. Always rendered (even
// with no history yet) since it's opened deliberately via its own button,
// not shown automatically like the active strip above.
function securityAlertsHistoryHTML(deviceHistory, masterHistory, studentNameById, isOpen) {
  const merged = [
    ...masterHistory.map((a) => ({ resolvedAt: a.resolvedAt, html: masterLoginAlertItemHTML(a, studentNameById, true) })),
    ...deviceHistory.map((a) => ({ resolvedAt: a.resolvedAt, html: deviceAlertItemHTML(a, studentNameById, true) })),
  ].sort((x, y) => new Date(y.resolvedAt) - new Date(x.resolvedAt));
  const body = merged.length
    ? `<div class="focus-list">${merged.map((m) => m.html).join('')}</div>`
    : '<p class="placeholder-desc">אין עדיין התראות שטופלו.</p>';
  return personalModalHTML('securityAlertsHistory', 'היסטוריית התראות אבטחה', body, isOpen);
}

// Master-only, edit mode only -- switches this page between the master's
// own management view and exactly what a student sees (demo data, nothing
// real is read or written). Same look as the lesson/guidance "תצוגה:" rows.
// Master / student view: one switch, like the old iPhone ring/silent switch --
// a round knob sliding inside a rounded track; the knob says which view is on.
function personalViewToggleHTML(viewAsStudent) {
  return `
    <div class="personal-view-toggle">
      <button type="button" class="view-switch${viewAsStudent ? ' is-student' : ''}" role="switch" aria-checked="${viewAsStudent}"
        aria-label="${viewAsStudent ? 'תצוגת תלמיד' : 'תצוגת מאסטר'}" data-personal-view="${viewAsStudent ? 'master' : 'student'}">
        <span class="view-switch-knob">${viewAsStudent ? 'תלמיד' : 'מאסטר'}</span>
      </button>
    </div>`;
}

function masterPageHTML(
  students,
  recentItems,
  studentNameById,
  isComposeOpen,
  recentSentModalOpen,
  editingAnnouncementKey,
  wheelSentences,
  isWheelManagerOpen,
  editingWheelSentence,
  wheelSentencesModalOpen,
  securityAlerts,
  masterLoginAlerts,
  securityBubbleOpen,
  deviceAlertsHistory,
  masterLoginAlertsHistory,
  securityHistoryOpen,
  viewToggleHTML,
  streakRewardsBodyHTML,
  isStreakRewardsOpen,
  boardButtonHTML
) {
  return `
    <div class="admin-page personal-page personal-page-master">
      ${viewToggleHTML}
      ${statsLineHTML(students)}
      <div class="admin-page-header personal-page-header">
        <h1 class="gold-title placeholder-title">שלום ג'אוריוס האגדי</h1>
        <img src="assets/jaurius-mask-logo-240.png" alt="" class="personal-page-icon">
      </div>
      <div class="personal-page-actions">
        <a href="#/admin" class="admin-manage-link">ניהול מערכת ומשתמשים</a>
        ${boardButtonHTML}
      </div>
      <div class="master-top personal-top">
        <div class="master-fire">${masterFireHTML()}</div>
        ${wheelSentencesScrollHTML(wheelSentences)}
      </div>
      ${securityAlertsHTML(securityAlerts, masterLoginAlerts, studentNameById, securityBubbleOpen)}
      ${securityAlertsHistoryHTML(deviceAlertsHistory, masterLoginAlertsHistory, studentNameById, securityHistoryOpen)}
      ${composeFormHTML(students, isComposeOpen)}
      ${accordionHTML(
        'daily-wheel-sentences',
        'ניהול משפטים לרכיב היומי',
        dailyWheelManagerHTML({ sentences: wheelSentences, editing: editingWheelSentence }),
        { isOpen: isWheelManagerOpen, titleClass: 'personal-block-title' }
      )}
      ${accordionHTML('streak-rewards', 'ניהול מתנות הרצף', streakRewardsBodyHTML, { isOpen: isStreakRewardsOpen, titleClass: 'personal-block-title' })}
    </div>
    ${recentSentModalHTML(recentItems, studentNameById, recentSentModalOpen, editingAnnouncementKey)}
    ${dailyWheelSentencesModalHTML(wheelSentences, wheelSentencesModalOpen)}`;
}

export async function mountPersonalPage(container, session) {
  // Whether the master's "ניהול עדכונים" panel is open -- kept across
  // re-renders (sending a message re-renders the whole page).
  const openAccordions = new Set();
  // The master's own already-fetched "recently sent" rows, kept in local
  // closure state so deleting one announcement can patch this list and
  // repaint just that card -- no network refetch, no page reload.
  let recentItemsCache = [];
  let studentNameByIdCache = new Map();
  // Master-only: "מה נשלח לאחרונה" popup open state + which announcement
  // (if any) is currently shown as an edit form -- kept across the local
  // render() calls other master actions already trigger, same reasoning
  // as the student popup state below.
  let recentSentModalOpen = false;
  let editingAnnouncementKey = null;
  // Master-only: the daily-wheel sentence bank, kept in local closure state
  // like every other management list on this page so add/edit/delete never
  // needs a network refetch to repaint.
  let wheelSentencesCache = [];
  let editingWheelSentenceId = null;
  // Master-only: whether the "משפטים קיימים" compact-list modal is open --
  // same closure-state pattern as every other popup on this page.
  let wheelSentencesModalOpen = false;
  // Master-only: basic multi-device security-alert heuristic (see
  // data/loginEventsStore.js's computeSecurityAlerts), persisted into
  // device_alerts (data/deviceAlertsStore.js) so each one has an identity a
  // "טופל" action can target. Synced once on mount and again on demand via
  // "הרץ בדיקת אבטחה" -- both times a plain local repaint, never a full
  // page reload.
  let securityAlertsCache = [];
  // Master-only: persisted brute-force-against-master alerts (see
  // data/masterLoginAlertsStore.js) -- fetched alongside the multi-device
  // heuristic above, same "once on load + on demand" pattern.
  let masterLoginAlertsCache = [];
  let securityBubbleOpen = false;
  let securityChecked = false;
  // Master-only: "היסטוריית התראות אבטחה" -- every alert already marked
  // "טופל", from both kinds. Fetched lazily (only when the history modal is
  // actually opened) since it's a deliberate look-back action, not part of
  // the page's normal load.
  let deviceAlertsHistoryCache = [];
  let masterLoginAlertsHistoryCache = [];
  let securityHistoryOpen = false;
  let securityHistoryLoaded = false;
  // Student-only: whether each popup is open -- kept across the local
  // render() calls other student actions already trigger (mark task
  // done, resume dismiss, notebook save), so none of those accidentally
  // close a popup the student has open.
  let boardModalOpen = false;
  let trailModalOpen = false;
  // Student-only: the "דיוק יומי" left-side drawer's open/closed state --
  // kept across the same local render() calls as the two popups above, for
  // the same reason (an unrelated action re-rendering the page must never
  // silently close a drawer the student has open).
  let wheelDrawerOpen = false;
  // Student-only: the wheel-tab arrow hint is shown at most once per page
  // load, and (see wireWheelDrawer) not again after "הבנתי" twice.
  let wheelHintDoneThisLoad = false;
  // Master-only: edit-mode toggle between the master's own page and a demo
  // student view; plus the streak-gifts manager's own list/edit state.
  // The master's student view stays on across visits until he switches back.
  let masterViewAsStudent = (() => { try { return localStorage.getItem('hk_master_view') === 'student'; } catch (e) { return false; } })();
  let streakRewardsCache = [];
  let streakClaimsCache = [];
  let editingStreakRewardId = null;

  // The master's "תצוגת תלמיד": the real student page markup + wiring, but
  // with the demo id and only the pure, non-mutating interactions wired
  // (popups, drawer, streak road with fixed demo numbers) -- writing a
  // note / marking a task done / spinning the wheel stay inert.
  async function renderStudentPreview() {
    const { html } = await studentPageHTML(DEMO_SESSION, {
      boardModalOpen,
      trailModalOpen,
      wheelDrawerOpen,
      forceWheelHint: true,
      boardSession: session,
    });
    container.innerHTML = `
      <div class="admin-page personal-view-toggle-wrap">${personalViewToggleHTML(true)}</div>
      ${auth.isEditMode() ? `<div class="admin-preview-tools"><label class="preview-day">ימים ברצף <input type="number" id="previewDayInput" min="1" max="120" inputmode="numeric" value="${previewDay}"></label></div>` : ''}
      ${html}`;
    wireViewToggle();
    wireTrailNote();
    wireStudentPopups();
    wireTrailExpand(container);
    wireWheelDrawer(true);
    const tabTimerEl = container.querySelector('#wheelTabTimer');
    mountDailyWheel(
      container.querySelector('#dailyWheel'),
      DEMO_SESSION,
      (display) => {
        if (tabTimerEl) tabTimerEl.textContent = display || 'זמין';
      },
      { demoSpin: true }
    );
    mountStreak(container, DEMO_SESSION, { demoState: { ...DEMO_STREAK, currentStreak: previewDay, bestStreak: previewDay } });
    // his own path, with his own controls (see chargeDays.js)
    mountChargeDays(container, session, { preview: true }).then(() => showFirstHints(container, session.id));
    // edit mode only: type the streak day to show (the fire, map and lever follow)
    const dayInput = container.querySelector('#previewDayInput');
    if (dayInput) {
      dayInput.addEventListener('change', () => {
        const v = Math.round(Number(dayInput.value));
        if (!Number.isFinite(v) || v < 1) return;
        previewDay = Math.min(120, v);
        try { localStorage.setItem('hk_preview_day', String(previewDay)); } catch (e) { /* ignore */ }
        renderStudentPreview();
      });
    }
    wireAttachmentLinks(container);
  }

  function wireViewToggle() {
    container.querySelectorAll('[data-personal-view]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        masterViewAsStudent = btn.dataset.personalView === 'student';
        try { localStorage.setItem('hk_master_view', masterViewAsStudent ? 'student' : 'master'); } catch (e) { /* ignore */ }
        wheelDrawerOpen = false;
        boardModalOpen = false;
        trailModalOpen = false;
        await render();
      });
    });
  }

  async function render() {
    if (session.role === 'admin' && masterViewAsStudent) {
      await renderStudentPreview();
      return;
    }
    if (session.role === 'admin') {
      // A single broadcast to every student already fans out into one row
      // per student (see focusStore.createBroadcast), so with a school of
      // ~100 students one broadcast alone is ~100 rows -- fetch enough raw
      // rows that "last 8 sent items" below still covers several sends,
      // not just the latest one or two.
      const [allUsers, recentItems, wheelSentences, streakRewards, streakClaims, recentComments] = await Promise.all([
        usersStore.getAll(),
        focusStore.getSentByAdmin(1000),
        dailyWheelStore.sentences.getAll(),
        streakStore.rewards.getAll(),
        streakStore.claims.getAll(),
        commentsStore.getRecent(),
      ]);
      streakRewardsCache = streakRewards;
      streakClaimsCache = streakClaims;
      const students = allUsers.filter((u) => u.role !== 'admin');
      studentNameByIdCache = new Map(students.map((u) => [u.id, u.fullName]));
      recentItemsCache = recentItems;
      wheelSentencesCache = wheelSentences;
      // Security check runs automatically once on the page's first load,
      // then only again on demand ("הרץ בדיקת אבטחה") -- NOT on every
      // render() this page already triggers for unrelated actions (sending
      // a message, editing a wheel sentence, ...), which would otherwise
      // needlessly re-fetch the full login_events table each time.
      if (!securityChecked) {
        securityChecked = true;
        // studentNameByIdCache is already non-admin only (see just above) --
        // reused here so the master's own logins/checks can never raise a
        // "suspicious usage" alert about themselves.
        const events = await loginEventsStore.getAll();
        const candidates = computeSecurityAlerts(events, studentNameByIdCache);
        await deviceAlertsStore.syncActive(candidates);
        const [deviceAlerts, masterAlerts] = await Promise.all([deviceAlertsStore.getActive(), masterLoginAlertsStore.getActive()]);
        securityAlertsCache = deviceAlerts;
        masterLoginAlertsCache = masterAlerts;
      }
      const editingWheelSentence = editingWheelSentenceId
        ? wheelSentencesCache.find((s) => s.id === editingWheelSentenceId)
        : null;
      container.innerHTML = masterPageHTML(
        students,
        recentItemsCache,
        studentNameByIdCache,
        openAccordions.has('compose-focus'),
        recentSentModalOpen,
        editingAnnouncementKey,
        wheelSentencesCache,
        openAccordions.has('daily-wheel-sentences'),
        editingWheelSentence,
        wheelSentencesModalOpen,
        securityAlertsCache,
        masterLoginAlertsCache,
        securityBubbleOpen,
        deviceAlertsHistoryCache,
        masterLoginAlertsHistoryCache,
        securityHistoryOpen,
        personalViewToggleHTML(false),
        streakRewardsManagerHTML({
          rewards: streakRewardsCache,
          claims: streakClaimsCache,
          nameById: studentNameByIdCache,
          rewardById: new Map(streakRewardsCache.map((r) => [r.id, r])),
          editing: editingStreakRewardId ? streakRewardsCache.find((r) => r.id === editingStreakRewardId) : null,
        }),
        openAccordions.has('streak-rewards'),
        personalBoardButtonHTML(boardUnseen(session, [], recentComments))
      ) + boardModalHTML([], recentComments, boardModalOpen) + wheelDrawerHTML(wheelDrawerOpen);
      wireViewToggle();
      wireBoard();
      wakeFires(container);
      wireMasterFire(container);
      wireSentenceReel();
      wireStreakRewardsManager(container, {
        rewards: streakRewardsCache,
        rerender: render,
        getEditingId: () => editingStreakRewardId,
        setEditingId: (v) => { editingStreakRewardId = v; },
      });
      wireMasterHandlers();
      wireAccordions(container, { state: openAccordions, rerender: render });
      // Same left-side "דיוק יומי" drawer the students get -- the master
      // sees the daily sentence the same way, using the identical widget.
    } else {
      const { html, resumeLessonId } = await studentPageHTML(session, { boardModalOpen, trailModalOpen, wheelDrawerOpen });
      container.innerHTML = html;
      wireTrailNote();
      wireStudentHandlers(resumeLessonId);
      wireTrailExpand(container);
      wireWheelDrawer();
      mountStreak(container, session);
      mountChargeDays(container, session).then(() => showFirstHints(container, session.id));
      const tabTimerEl = container.querySelector('#wheelTabTimer');
      mountDailyWheel(container.querySelector('#dailyWheel'), session, (display) => {
        if (tabTimerEl) tabTimerEl.textContent = display || 'זמין';
      });
    }
    wireAttachmentLinks(container);
  }

  // Repaints ONLY the "מה נשלח לאחרונה" popup body from the current
  // in-memory list -- used after edit/delete so the rest of the page
  // (compose form, stats, accordion open/closed state) is never touched.
  function repaintRecentSentList() {
    const body = container.querySelector('#recentSentOverlay .personal-modal-body');
    if (!body) return;
    body.innerHTML = recentSentBodyHTML(recentItemsCache, studentNameByIdCache, editingAnnouncementKey);
    wireRecentSentRowActions();
    wireAttachmentLinks(body);
  }

  function wireRecentSentRowActions() {
    container.querySelectorAll('[data-action="edit-announcement"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingAnnouncementKey = btn.closest('[data-key]').dataset.key;
        repaintRecentSentList();
      });
    });
    container.querySelectorAll('[data-action="cancel-edit-announcement"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingAnnouncementKey = null;
        repaintRecentSentList();
      });
    });
    container.querySelectorAll('.recent-edit-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const key = form.closest('[data-key]').dataset.key;
        const title = form.querySelector('.recent-edit-title').value.trim();
        const text = form.querySelector('.recent-edit-text').value.trim();
        if (!text) return;
        const group = recentItemsCache.filter((i) => (i.broadcastId || i.id) === key);
        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        const ok = await focusStore.updateGroup(group, { title, text });
        submitBtn.disabled = false;
        if (ok) {
          recentItemsCache = recentItemsCache.map((i) => ((i.broadcastId || i.id) === key ? { ...i, title, text } : i));
          editingAnnouncementKey = null;
        }
        repaintRecentSentList();
      });
    });
    container.querySelectorAll('[data-action="delete-announcement"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.closest('[data-key]').dataset.key;
        if (!window.confirm('אתה בטוח שאתה רוצה למחוק את ההודעה?')) return;
        const group = recentItemsCache.filter((i) => (i.broadcastId || i.id) === key);
        btn.disabled = true;
        const ok = await focusStore.removeGroup(group);
        if (ok) {
          recentItemsCache = recentItemsCache.filter((i) => (i.broadcastId || i.id) !== key);
          repaintRecentSentList();
        } else {
          btn.disabled = false;
        }
      });
    });
  }

  // "דיוק יומי" left-side drawer -- open/close (tab, X, overlay click) plus
  // a mobile swipe-left-to-close gesture. Purely a shell around the
  // untouched daily-wheel widget already mounted inside it; none of this
  // reads or changes the 24h lock state.
  let masterReelIdx = 0;
  function wireSentenceReel() {
    const drum = container.querySelector('#masterReelDrum');
    if (!drum) return;
    const list = wheelSentencesCache;
    if (!list.length) {
      drum.innerHTML = '<div class="reel-item is-empty">אין עדיין משפטים.</div>';
      return;
    }
    drum.innerHTML = list.map((x) => `<div class="reel-item">${escapeHtml(x.text)}</div>`).join('');
    const items = Array.from(drum.children);
    const ITEM = 58;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    drum.style.setProperty('--pad', Math.max(0, (drum.clientHeight - ITEM) / 2) + 'px');
    // Cylinder: the line in the middle is full size, the ones above and below
    // curve away, shrink and fade.
    let raf = 0;
    const paint = () => {
      raf = 0;
      const mid = drum.scrollTop + drum.clientHeight / 2;
      let best = 0;
      let bestD = Infinity;
      items.forEach((el, idx) => {
        const d = (el.offsetTop + ITEM / 2 - mid) / ITEM;
        const ad = Math.abs(d);
        if (ad < bestD) { bestD = ad; best = idx; }
        if (still) return;
        el.style.opacity = String(Math.max(0.12, 1 - 0.5 * ad));
        el.style.transform = `perspective(240px) rotateX(${(-d * 26).toFixed(1)}deg) scale(${Math.max(0.7, 1 - 0.1 * ad).toFixed(3)})`;
      });
      masterReelIdx = best;
    };
    drum.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
    drum.scrollTop = masterReelIdx * ITEM;
    paint();
  }

  let previewDay = (() => {
    try {
      const v = Number(localStorage.getItem('hk_preview_day'));
      return Number.isFinite(v) && v >= 1 && v <= 120 ? v : 1;
    } catch (e) {
      return 1;
    }
  })();
  function wireWheelDrawer(preview = false) {
    const lever = container.querySelector('#leverBtn');
    const wheel = container.querySelector('#dailyWheel');
    if (!lever || !wheel) return;
    const timerEl = container.querySelector('#leverTimer');
    let locked = false;
    let busy = false;
    // The wheel reports its lock state (also the countdown) after loading and
    // after every pull.
    wheel.addEventListener('wheel:lock', (e) => {
      locked = e.detail.locked;
      if (locked) busy = false;
      if (!busy) lever.classList.toggle('is-pulled', locked);
      lever.classList.toggle('is-used', locked);
      lever.classList.toggle('is-ready', !locked);
      if (timerEl) timerEl.textContent = locked ? e.detail.display : '';
    });
    lever.addEventListener('click', () => {
      if (busy) return;
      if (locked) {
        lever.classList.remove('is-nudge');
        void lever.offsetWidth;
        lever.classList.add('is-nudge');
        return;
      }
      busy = true;
      lever.classList.add('is-pulled');
      const open = container.querySelector('#streakOpenBtn');
      const host = open && open.querySelector('.streak-btn-flame');
      if (preview && host) {
        // master's student view: every pull is one more day on the fire
        previewDay = previewDay >= 70 ? 1 : previewDay + 1;
        try { localStorage.setItem('hk_preview_day', String(previewDay)); } catch (e) { /* ignore */ }
        host.innerHTML = fireHTML(previewDay);
        const cnt = open.querySelector('.streak-btn-count');
        if (cnt) cnt.textContent = String(previewDay);
        wakeFires(open);
        open.dispatchEvent(new CustomEvent('streak:preview', { detail: { day: previewDay } }));
      }
      const gate = igniteFlame(host);
      wheel.dispatchEvent(new CustomEvent('wheel:pull', { detail: { gate } }));
      // Safety: if nothing got saved (no sentences / network), the lever comes back up.
      setTimeout(() => {
        if (!locked) {
          busy = false;
          lever.classList.remove('is-pulled');
        }
      }, 12000);
    });
  }

  // The post-it "צידה לדרך + הכלים שלי": on tap it first slides out of the
  // notebook, then the popup opens. A capture listener on the button itself
  // holds the first click back, then re-fires it once the animation is done --
  // the existing open handlers (wired AFTER this) run unchanged. Must be wired
  // before wireStudentPopups / wireStudentHandlers.
  function wireTrailNote() {
    const note = container.querySelector('#trailToolsOpenBtn');
    if (!note) return;
    note.addEventListener('click', (e) => {
      if (note.dataset.pulled === '1') {
        delete note.dataset.pulled;
        return;
      }
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      e.stopImmediatePropagation();
      if (note.classList.contains('is-pulling')) return;
      note.classList.add('is-pulling');
      setTimeout(() => {
        note.classList.remove('is-pulling');
        note.dataset.pulled = '1';
        note.click();
      }, 380);
    }, true);
  }

  // Pure open/close for the two student popups -- used by the master's
  // student-view preview (nothing is saved there, except that the master's
  // own board count is cleared, like on the master's page).
  function wireStudentPopups() {
    [['boardOpenBtn', 'boardOverlay', 'boardClose'], ['trailToolsOpenBtn', 'trailOverlay', 'trailClose']].forEach(([btnId, overlayId, closeId]) => {
      const btn = container.querySelector('#' + btnId);
      const overlay = container.querySelector('#' + overlayId);
      if (!btn || !overlay) return;
      btn.addEventListener('click', () => {
        overlay.hidden = false;
        if (btnId !== 'boardOpenBtn') return;
        markBoardSeen(session);
        btn.querySelector('.personal-badge')?.remove();
      });
      const close = () => {
        overlay.hidden = true;
      };
      container.querySelector('#' + closeId)?.addEventListener('click', close);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close();
      });
    });
  }

  function wireBoard() {
    // "לוח מודעות ועדכונים" popup -- opening it marks every broadcast seen
    // right away (the badge count is purely a local-storage "last seen"
    // timestamp, see boardSeenAt/markBoardSeen -- no server round trip
    // needed to clear it).
    const boardBtn = container.querySelector('#boardOpenBtn');
    const boardOverlay = container.querySelector('#boardOverlay');
    if (boardBtn && boardOverlay) {
      boardBtn.addEventListener('click', () => {
        boardModalOpen = true;
        boardOverlay.hidden = false;
        markBoardSeen(session);
        boardBtn.querySelector('.personal-badge')?.remove();
      });
      const closeBoardModal = () => {
        boardModalOpen = false;
        boardOverlay.hidden = true;
      };
      container.querySelector('#boardClose')?.addEventListener('click', closeBoardModal);
      boardOverlay.addEventListener('click', (e) => {
        if (e.target === boardOverlay) closeBoardModal();
      });
    }
  }

  function wireStudentHandlers(resumeLessonId) {
    const resumeDismiss = container.querySelector('#resumeDismissBtn');
    if (resumeDismiss) {
      resumeDismiss.addEventListener('click', (e) => {
        e.preventDefault();
        if (resumeLessonId) sessionStorage.setItem(RESUME_DISMISS_KEY, resumeLessonId);
        render();
      });
    }

    container.querySelectorAll('.focus-done-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await focusStore.markDone(btn.dataset.id);
        render();
      });
    });

    wireBoard();

    // "צידה לדרך + הכלים שלי" popup.
    const trailBtn = container.querySelector('#trailToolsOpenBtn');
    const trailOverlay = container.querySelector('#trailOverlay');
    if (trailBtn && trailOverlay) {
      trailBtn.addEventListener('click', () => {
        trailModalOpen = true;
        trailOverlay.hidden = false;
      });
      const closeTrailModal = () => {
        trailModalOpen = false;
        trailOverlay.hidden = true;
      };
      container.querySelector('#trailClose')?.addEventListener('click', closeTrailModal);
      trailOverlay.addEventListener('click', (e) => {
        if (e.target === trailOverlay) closeTrailModal();
      });
    }

    // "תיק אישי" free-writing -- the notebook page itself is the field;
    // save just appends the new entry and repaints locally, same pattern
    // every other student action on this page already uses.
    const notebookSaveBtn = container.querySelector('#notebookSaveBtn');
    if (notebookSaveBtn) {
      notebookSaveBtn.addEventListener('click', async () => {
        const input = container.querySelector('#notebookInput');
        const text = input.value.trim();
        if (!text) return;
        notebookSaveBtn.disabled = true;
        const created = await notebookStore.create({ studentId: session.id, text });
        notebookSaveBtn.disabled = false;
        if (created) render();
      });
    }
  }

  function wireMasterHandlers() {
    const form = container.querySelector('#focusComposeForm');
    const errorEl = container.querySelector('#focusSendError');
    const studentSelect = container.querySelector('#focusStudentSelect');
    const existingList = container.querySelector('#focusExistingList');
    // All real student ids currently in the dropdown -- used only for "no
    // student chosen" broadcasts, so a broadcast always reaches exactly
    // the same set the dropdown itself offers to pick from individually.
    const allStudentIds = Array.from(studentSelect.querySelectorAll('option'))
      .map((o) => o.value)
      .filter(Boolean);

    async function renderExistingForCurrentStudent() {
      const studentId = studentSelect.value;
      if (!studentId) {
        existingList.innerHTML = '';
        return;
      }
      const items = await focusStore.getForStudent(studentId);
      existingList.innerHTML = items.length
        ? `<p class="admin-focus-existing-title">מה שכבר נשלח:</p>${items.map((i) => focusItemHTML(i, { forAdmin: true })).join('')}`
        : '';
      wireAttachmentLinks(existingList);
    }

    studentSelect.addEventListener('change', renderExistingForCurrentStudent);
    renderExistingForCurrentStudent();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.textContent = '';
      errorEl.classList.remove('show');

      const title = container.querySelector('#focusTitleInput').value.trim();
      const text = container.querySelector('#focusTextInput').value.trim();
      const type = container.querySelector('#focusTypeSelect').value;
      const isImportant = container.querySelector('#focusImportantCheckbox').checked;
      const file = container.querySelector('#focusAttachmentInput').files[0] || null;
      const studentId = studentSelect.value;

      if (!text) {
        errorEl.textContent = 'יש להזין תוכן להודעה.';
        errorEl.classList.add('show');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      let ok;
      if (!studentId) {
        const created = await focusStore.createBroadcast({
          studentIds: allStudentIds,
          type,
          title,
          text,
          isImportant,
          createdBy: session.id,
          file,
        });
        ok = created.length > 0;
      } else {
        const created = await focusStore.create({ studentId, type, title, text, isImportant, createdBy: session.id, file });
        ok = !!created;
      }

      submitBtn.disabled = false;
      if (!ok) {
        errorEl.textContent = 'השליחה נכשלה, נסה שוב.';
        errorEl.classList.add('show');
        return;
      }

      await render();
    });

    // "מה נשלח לאחרונה" popup -- opens/closes locally, no reload.
    const recentBtn = container.querySelector('#recentSentOpenBtn');
    const recentOverlay = container.querySelector('#recentSentOverlay');
    if (recentBtn && recentOverlay) {
      recentBtn.addEventListener('click', () => {
        recentSentModalOpen = true;
        recentOverlay.hidden = false;
      });
      const closeRecentModal = () => {
        recentSentModalOpen = false;
        editingAnnouncementKey = null;
        recentOverlay.hidden = true;
      };
      container.querySelector('#recentSentClose')?.addEventListener('click', closeRecentModal);
      recentOverlay.addEventListener('click', (e) => {
        if (e.target === recentOverlay) closeRecentModal();
      });
    }
    wireRecentSentRowActions();

    wireDailyWheelManager(container, {
      sentences: wheelSentencesCache,
      rerender: render,
      getEditingId: () => editingWheelSentenceId,
      setEditingId: (v) => { editingWheelSentenceId = v; },
    });
    wireDailyWheelSentencesModal(container, {
      sentences: wheelSentencesCache,
      rerender: render,
      getEditingId: () => editingWheelSentenceId,
      setEditingId: (v) => { editingWheelSentenceId = v; },
      setOpen: (v) => { wheelSentencesModalOpen = v; },
    });

    // "התראות אבטחה" -- re-running the check refetches login_events fresh
    // (unlike the automatic once-on-load check above) and repaints via the
    // same full render() every other master action here already uses; the
    // strip/bubble itself just opens and closes locally.
    const runCheckBtn = container.querySelector('#runSecurityCheckBtn');
    if (runCheckBtn) {
      runCheckBtn.addEventListener('click', async () => {
        runCheckBtn.disabled = true;
        const [allUsers, events] = await Promise.all([usersStore.getAll(), loginEventsStore.getAll()]);
        // Students only -- never the master -- see computeSecurityAlerts'
        // own comment for why an unresolved id (including the master's)
        // must never raise a "suspicious usage" alert.
        const usersById = new Map(allUsers.filter((u) => u.role !== 'admin').map((u) => [u.id, u.fullName]));
        const candidates = computeSecurityAlerts(events, usersById);
        await deviceAlertsStore.syncActive(candidates);
        const [deviceAlerts, masterAlerts] = await Promise.all([deviceAlertsStore.getActive(), masterLoginAlertsStore.getActive()]);
        securityAlertsCache = deviceAlerts;
        masterLoginAlertsCache = masterAlerts;
        runCheckBtn.disabled = false;
        await render();
      });
    }
    const securityStripBtn = container.querySelector('#securityAlertsStripBtn');
    const securityOverlay = container.querySelector('#securityAlertsOverlay');
    if (securityStripBtn && securityOverlay) {
      securityStripBtn.addEventListener('click', () => {
        securityBubbleOpen = true;
        securityOverlay.hidden = false;
      });
      const closeSecurityModal = () => {
        securityBubbleOpen = false;
        securityOverlay.hidden = true;
      };
      container.querySelector('#securityAlertsClose')?.addEventListener('click', closeSecurityModal);
      securityOverlay.addEventListener('click', (e) => {
        if (e.target === securityOverlay) closeSecurityModal();
      });
    }
    // "היסטוריית התראות אבטחה" -- fetched lazily, only the first time this
    // modal is actually opened (repeat opens in the same page visit reuse
    // the already-fetched cache; "הרץ בדיקת אבטחה" never touches it).
    const historyBtn = container.querySelector('#securityHistoryBtn');
    const historyOverlay = container.querySelector('#securityAlertsHistoryOverlay');
    if (historyBtn && historyOverlay) {
      historyBtn.addEventListener('click', async () => {
        securityHistoryOpen = true;
        if (!securityHistoryLoaded) {
          historyBtn.disabled = true;
          const [deviceHistory, masterHistory] = await Promise.all([deviceAlertsStore.getHistory(), masterLoginAlertsStore.getHistory()]);
          deviceAlertsHistoryCache = deviceHistory;
          masterLoginAlertsHistoryCache = masterHistory;
          securityHistoryLoaded = true;
          historyBtn.disabled = false;
        }
        await render();
      });
      const closeHistoryModal = () => {
        securityHistoryOpen = false;
        const overlay = container.querySelector('#securityAlertsHistoryOverlay');
        if (overlay) overlay.hidden = true;
      };
      container.querySelector('#securityAlertsHistoryClose')?.addEventListener('click', closeHistoryModal);
      historyOverlay.addEventListener('click', (e) => {
        if (e.target === historyOverlay) closeHistoryModal();
      });
    }
    // "חסום משתמש" inside a master-login-brute-force alert -- only ever
    // rendered when a likely student device was found (see
    // masterLoginAlertItemHTML). Requires explicit master confirmation,
    // reuses the exact same status update manageUsers.js's own block/unblock
    // toggle already uses (a plain admin-gated RLS update) -- never deletes
    // the user, never touches any other permission.
    container.querySelectorAll('.master-alert-block-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const studentId = btn.dataset.studentId;
        const studentName = btn.dataset.studentName || 'המשתמש';
        if (!studentId) return;
        if (!window.confirm(`האם לחסום את הגישה של ${studentName} למערכת?`)) return;
        btn.disabled = true;
        await usersStore.update(studentId, { status: 'blocked' });
        await render();
      });
    });
    // "טופל" -- moves one active alert (either kind) into "היסטוריית
    // התראות אבטחה" without deleting it. If the same pattern happens again
    // later, syncActive/record-failed-login open a BRAND NEW active alert
    // instead of reopening this one (see the partial unique indexes in the
    // migration) -- resolving never suppresses future detection.
    container.querySelectorAll('.security-alert-resolve-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.resolveKind;
        const id = btn.dataset.resolveId;
        if (!id) return;
        btn.disabled = true;
        const ok = kind === 'device' ? await deviceAlertsStore.resolve(id) : await masterLoginAlertsStore.resolve(id);
        if (ok) {
          // Drop it from the ACTIVE cache right away -- render()'s own
          // security-check fetch only runs once per page mount (see
          // securityChecked), so without this the just-resolved alert
          // would keep showing until a full page reload.
          if (kind === 'device') {
            securityAlertsCache = securityAlertsCache.filter((a) => a.id !== id);
          } else {
            masterLoginAlertsCache = masterLoginAlertsCache.filter((a) => a.id !== id);
          }
          securityHistoryLoaded = false; // next history open re-fetches, picking up this newly-resolved row
          await render();
        } else {
          btn.disabled = false;
        }
      });
    });
  }

  await render();
}
