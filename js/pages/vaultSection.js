// User-facing pages for the "הכספת" section: lesson tabs + top ticker that
// blends admin-authored highlight phrases with approved student comments
// (mountVaultHome), and the single-lesson viewer with the "מצפיתי בשיעור"
// toggle + personal comment form + approved comments for that lesson
// (mountVaultLesson). Watch state reuses progressStore exactly like every
// other lesson engine in the app.
//
// Content-visibility bypass (seeing inactive lessons) follows
// auth.isEditMode() rather than raw auth.isAdmin() -- in user-experience
// mode the master sees exactly what a regular user would see. Edit-mode
// only adds inline management directly on this page (lesson add/reorder/
// hide/delete, embed + hint + description-mode editing, ticker phrase
// management, comment moderation) -- there is no separate /admin page for
// any of this anymore.
//
// Master actions never trigger a full-page refetch: each mount function
// fetches its data ONCE via loadData(), keeps it in local closure
// variables, and every management action (save/edit/delete/toggle/
// reorder/link) patches those local variables from the store call's own
// return value, then calls the local, synchronous paint() to redraw --
// no "טוען..." flash, no re-hitting the network for a small action. Only
// the very first mount, or a genuine student-facing action outside edit
// mode (marking a lesson watched, posting a personal comment), still goes
// through the network -- those aren't the "reload feeling" this exists to
// avoid, and were left exactly as they worked before.

import { vaultFilmsHTML, mountVaultFilms, weeklyPicks, shuffled } from '../vaultFilms.js';
import { vaultStore } from '../data/vaultStore.js';
import { commentsStore } from '../data/commentsStore.js';
import { progressStore } from '../data/progressStore.js';
import { contentStore } from '../data/contentStore.js';
import { journalStore } from '../data/journalStore.js';
import { auth } from '../auth.js';
import { editableField, wireEditableFields, reorderButtonsHTML, wireReorderButtons } from '../inlineEdit.js';
import {
  buildTickerItems,
  tickerHTML,
  wireTicker,
  highlightsManagerHTML,
  wireHighlightsManager,
  trailNotesForLesson,
  trailNotesHTML,
  trailManagerHTML,
  wireTrailManager,
  wireTrailNotesJournalSave,
  wireTrailExpand,
} from '../insightsTicker.js';
import {
  topicsFilterHTML,
  wireTopicsFilter,
  filterLessonsByTopics,
  topicsManagerHTML,
  wireTopicsManager,
} from '../topicsFilter.js';
import {
  organizeLessonsByGroup,
  lessonGroupHeaderHTML,
  groupsManagerHTML,
  wireGroupsManager,
} from '../lessonGroups.js';
import { accordionHTML, wireAccordions } from '../adminAccordion.js';
import { backButtonHTML, wirePageBackButton } from '../pageBackButton.js';
import {
  fetchLockedLessons,
  mergeLockedLessons,
  lockedTabHTML,
  wireLockedTabs,
  unlockButtonHTML,
  unlockFormRowHTML,
  wireUnlockForms,
} from '../lessonUnlock.js';

const STATUS_LABELS = { pending: 'ממתין', approved: 'מאושר', hidden: 'מוסתר' };
const STATUS_BADGE = { pending: '', approved: 'badge-active', hidden: 'badge-blocked' };

// Random order / focused frame of the Netflix films (see vaultFilms.js).
const filmState = { order: {}, pos: {}, tab: '', returnTo: null };

// Splits "שיעור 18 חלק א׳ - שם" into its number and its name for display
// only -- the saved title never changes. Titles without a number stay whole.
function splitLessonTitle(title) {
  const m = String(title || '').match(/^\s*(שיעור\s*\d+(?:\s*\([^)]*\))?(?:\s*חלק\s*\S+)?)\s*[-–]?\s*(.+)$/);
  return m ? { num: m[1], name: m[2] } : { num: '', name: String(title || '') };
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

// Only http(s) links are ever rendered as a real src/href -- blocks
// javascript:/data:/vbscript: and any other scheme from reaching the DOM.
function isSafeUrl(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}

function firstName(name) {
  return (name || 'משתמש').trim().split(/\s+/)[0];
}

function embedHTML(embedUrl) {
  if (!embedUrl || !isSafeUrl(embedUrl)) {
    return `
      <div class="video-placeholder">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z" fill="currentColor" stroke="none"/></svg>
        <span>לא הוגדר עדיין קישור וידאו לשיעור זה</span>
      </div>`;
  }
  return `
    <div class="embed-frame">
      <iframe src="${escapeAttr(embedUrl)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>
    </div>`;
}

export async function mountVaultHome(container, section, session) {
  // Which ticker phrase (if any) the master is currently editing -- kept
  // across re-renders so the edit form stays populated.
  let editingHighlightId = null;
  // Which lesson's title is currently being renamed inline (a fixed
  // pencil button in the row's action strip, not tied to the title's own
  // width -- see the lesson-row-title-form branch in the tabs map below).
  let editingLessonTitleId = null;
  // Which lesson's "נפתח ברצף של N ימים" field the master is editing.
  let editingUnlockId = null;
  // Which collapsible management panels are open -- kept across
  // re-renders so the panel the master is actively working in doesn't
  // snap shut on them.
  const openAccordions = new Set();
  // "ניהול משפטים בצג העליון" -- a modal, not an accordion (its list can
  // get long), so it gets its own open/closed flag instead of living in
  // openAccordions.
  let highlightsModalOpen = false;
  // Which topic (if any) the master is currently editing in "ניהול סינון
  // שיעורים".
  let editingTopicId = null;
  // Lesson-topic filter -- student-facing, local UI state only (never
  // persisted): off by default (everyone sees every lesson), and clearing
  // the toggle always clears any chosen topics too so re-enabling it
  // later starts from "show everything" again.
  let topicsFilterOn = false;
  const selectedTopicIds = new Set();
  // Which lesson-group (if any) the master is currently editing in "ניהול
  // סקשני שיעורים".
  let editingGroupId = null;
  // Which bonus folders (lesson groups) the student has opened -- local UI
  // state only, closed by default.
  const openBonusGroups = new Set();

  // Local state -- fetched once by loadData(), then patched in place by
  // each action. paint() only ever reads from these, never the network.
  let sectionRecord = null;
  let lessons = [];
  let userProgress = [];
  let highlights = [];
  let approvedComments = [];
  let topics = [];
  let groups = [];
  // Lesson ids only, most watched first -- for the Netflix view.
  let topIds = [];
  // Order and focus of the films: kept across repaints and on the way back
  // from a lesson; any other entry to the portal gets a fresh random order.
  if (!filmState.returnTo) Object.assign(filmState, { order: {}, pos: {}, tab: '' });

  async function loadData() {
    const editMode = auth.isEditMode();
    const [sr, ls, up, ac, hl, tp, gr, lk, tw] = await Promise.all([
      contentStore.sections.getById(section.id),
      editMode ? vaultStore.lessons.getAll() : vaultStore.lessons.getActive(),
      progressStore.getForUser(session.id),
      commentsStore.getApprovedAll(),
      editMode ? vaultStore.highlights.getAll() : vaultStore.highlights.getActive(),
      vaultStore.topics.getAll(),
      vaultStore.groups.getAll(),
      editMode ? [] : fetchLockedLessons('vault'),
      editMode ? [] : vaultStore.lessons.getTop(),
    ]);
    topics = tp;
    groups = gr;
    topIds = tw;
    sectionRecord = sr;
    lessons = mergeLockedLessons(ls, lk);
    userProgress = up;
    approvedComments = ac;
    highlights = hl;
  }

  // Edit mode shows the same split the student sees: the regular lessons
  // first, then each lesson-group (e.g. the bonuses) as its own list --
  // every list with its own "הוספת שיעור חדש" at its bottom. Unlike
  // organizeLessonsByGroup, empty buckets are kept so a list can still
  // receive its first lesson.
  function editBuckets() {
    const groupedIds = new Set();
    groups.forEach((g) => (g.linkedLessonIds || []).forEach((id) => groupedIds.add(id)));
    const buckets = [{ group: null, lessons: lessons.filter((l) => !groupedIds.has(l.id)) }];
    groups.forEach((g) => {
      const inGroup = (g.linkedLessonIds || []).map((id) => lessons.find((l) => l.id === id)).filter(Boolean);
      buckets.push({ group: g, lessons: inGroup });
    });
    return buckets;
  }

  // Writes one clean, unique `order` (0..n-1) following the bucket order,
  // touching only rows whose number actually changed. Duplicate order
  // values used to make a swap a no-op, which is why moves didn't stick.
  async function persistOrder(buckets) {
    const flat = buckets.flatMap((b) => b.lessons);
    await Promise.all(
      flat.map((l, i) => {
        if (l.order === i) return null;
        l.order = i;
        return vaultStore.lessons.update(l.id, { order: i });
      })
    );
    lessons = flat.concat(lessons.filter((l) => !flat.includes(l)));
  }

  function paint() {
    const editMode = auth.isEditMode();
    const label = (sectionRecord && sectionRecord.title) || section.label;
    const description = (sectionRecord && sectionRecord.description) || section.description;
    const completedIds = new Set(userProgress.filter((p) => p.isCompleted).map((p) => p.lessonId));
    // Topic filtering is a student-facing affordance only -- edit mode
    // always manages every lesson regardless of filter state.
    const visibleLessons = editMode ? lessons : filterLessonsByTopics(lessons, topics, selectedTopicIds);

    function lessonTabHTML(lesson) {
      if (lesson.locked) return lockedTabHTML(lesson);
      const done = completedIds.has(lesson.id);
      const { num, name } = splitLessonTitle(lesson.title);
      // "שרוול נמוג": the lesson image melts into the button's right edge
      // (RTL start); the watched marker sits on the left where the arrow
      // used to be. Rows without an image are the same clean button.
      return `
        <a class="lesson-tab vault-tab ${done ? 'is-done' : ''}${lesson.justMelted ? ' is-just-melted' : ''}${lesson.thumbUrl ? ' has-sleeve' : ''}" href="#/${section.id}/lesson/${lesson.id}">
          ${lesson.thumbUrl ? `<img class="vault-tab-sleeve" src="${escapeAttr(lesson.thumbUrl)}" alt="" loading="lazy" decoding="async">` : ''}
          <span class="vault-tab-text${name.length > 62 ? ' is-long' : ''}">
            ${num ? `<span class="vault-tab-num">${escapeHtml(num)}</span>` : ''}
            <span class="lesson-tab-title">${escapeHtml(name)}</span>
          </span>
          <span class="vault-tab-watch" aria-label="${done ? 'נצפה' : 'לא נצפה'}">${done ? '✓' : ''}</span>
        </a>`;
    }

    // Netflix view: everyone's top eight / this student's five, then a film per
    // topic. Always built from every lesson -- choosing by topic is what the
    // regular view's filter is for.
    function netflixFilms() {
      const main = (organizeLessonsByGroup(lessons, groups).find((b) => !b.group) || { lessons: [] }).lessons;
      const inTopics = (id) => topics.filter((t) => (t.linkedLessonIds || []).includes(id)).length;
      // a lesson that sits in most topics never opens a film, or they would all look the same
      const everywhere = new Set(main.filter((l) => topics.length > 3 && inTopics(l.id) > topics.length / 2).map((l) => l.id));
      const isIntro = (l) => /^\s*מבוא/.test(l.title || '');
      const ordered = (key, list) => {
        const have = (filmState.order[key] || []).map((id) => list.find((l) => l.id === id)).filter(Boolean);
        const fresh = list.filter((l) => !have.includes(l));
        const all = have.length ? [...have, ...fresh] : shuffled(list);
        const out = [...all.filter((l) => !everywhere.has(l.id))];
        const common = all.filter((l) => everywhere.has(l.id));
        common.forEach((l, i) => out.splice(have.length ? all.indexOf(l) : Math.min(out.length, 2 + i * 3), 0, l));
        filmState.order[key] = out.map((l) => l.id);
        return out;
      };
      const films = topics
        .map((t) => {
          const list = main.filter((l) => (t.linkedLessonIds || []).includes(l.id));
          return { key: `topic-${t.id}`, name: t.name, lessons: list };
        })
        .concat({ key: 'rest', name: topics.length ? 'שיעורים נוספים' : 'שיעורים', lessons: main.filter((l) => !topics.some((t) => (t.linkedLessonIds || []).includes(l.id))) })
        .filter((f) => f.lessons.length)
        .map((f) => ({ ...f, lessons: ordered(f.key, f.lessons) }));
      const tabs = [
        {
          key: 'everyone',
          name: 'טופ 8 של כולם',
          lessons: topIds.map((id) => lessons.find((l) => l.id === id)).filter((l) => l && !isIntro(l)).slice(0, 8),
        },
        {
          key: 'mine',
          name: 'טופ 5 בשבילך',
          lessons: weeklyPicks(session.id, main.filter((l) => !l.locked && !isIntro(l) && !everywhere.has(l.id)), completedIds),
        },
      ].filter((t) => t.lessons.length);
      return tabs.length ? [{ key: 'top5', tabs }, ...films] : films;
    }

    function lessonRowManageHTML(lesson, group = null) {
      // One clean row per lesson instead of a pill + a block of buttons
      // underneath it -- reorder on the row's leading (right, RTL) side,
      // title (ellipsis-truncated if long) in the middle, and a fixed
      // action strip on the trailing (left) side: a pencil that ALWAYS
      // stays visible regardless of title length (it lives in the action
      // strip, not glued to the text), hide/show, and a small round
      // delete icon. Every action here (edit/delete/hide/reorder) patches
      // local state and repaints -- no page reload.
      if (editingUnlockId === lesson.id) return unlockFormRowHTML(lesson, reorderButtonsHTML(lesson.id));
      if (editingLessonTitleId === lesson.id) {
        return `
          <div class="lesson-row-manage ${!lesson.isActive ? 'lesson-row-inactive' : ''}">
            <div class="lesson-row-reorder">${reorderButtonsHTML(lesson.id)}</div>
            <form class="lesson-row-title-form" data-lesson-id="${lesson.id}">
              <input type="text" class="editable-input" value="${escapeAttr(lesson.title)}">
              <button type="submit" class="edit-save" title="שמירה">✓</button>
              <button type="button" class="edit-cancel" data-cancel-title-edit data-lesson-id="${lesson.id}" title="ביטול">✕</button>
            </form>
          </div>`;
      }

      const titleHTML = escapeHtml(lesson.title);
      return `
        <div class="lesson-row-manage ${!lesson.isActive ? 'lesson-row-inactive' : ''}">
          <div class="lesson-row-reorder">${reorderButtonsHTML(lesson.id)}</div>
          <a class="lesson-row-title" href="#/${section.id}/lesson/${lesson.id}">
            <span class="lesson-tab-title">${titleHTML}</span>
          </a>
          <button type="button" class="lesson-row-edit" data-lesson-action="edit-title" data-lesson-id="${lesson.id}" title="עריכת שם">✎</button>
          ${
            group
              ? `<button type="button" class="lesson-row-edit lesson-row-feature ${group.featuredLessonId === lesson.id ? 'is-featured' : ''}" data-lesson-action="feature" data-group-id="${escapeAttr(group.id)}" data-lesson-id="${lesson.id}" title="${group.featuredLessonId === lesson.id ? 'ביטול בונוס מומלץ' : 'סימון כבונוס מומלץ'}">${group.featuredLessonId === lesson.id ? '★' : '☆'}</button>`
              : ''
          }
          ${unlockButtonHTML(lesson)}
          <button type="button" class="lesson-row-toggle ${!lesson.isActive ? 'is-hidden' : ''}" data-lesson-action="toggle-active" data-lesson-id="${lesson.id}" title="${lesson.isActive ? 'הסתרה' : 'הפעלה'}">${lesson.isActive ? '👁' : '🚫'}</button>
          <button type="button" class="lesson-row-delete" data-lesson-action="delete" data-lesson-id="${lesson.id}" title="מחיקה">🗑</button>
        </div>`;
    }

    // Student view only: lessons grouped under their own quiet text
    // headers (חלוקה פנימית) -- ungrouped lessons render exactly like
    // before (no header, one shared pill row); edit mode keeps the flat
    // management list untouched, per the "לא ליצור ממשק מסורבל" scope --
    // group ASSIGNMENT happens in its own small accordion below, not by
    // reorganizing this list.
    const netflixOn = !editMode && localStorage.getItem('vaultNetflixView') === '1';
    const studentBuckets = !editMode ? organizeLessonsByGroup(netflixOn ? lessons : visibleLessons, groups) : [];
    const films = netflixOn ? netflixFilms() : [];
    const groupedLessonListHTML = netflixOn
      ? vaultFilmsHTML(films) +
        // the films reuse the regular frozen-lesson buttons (window / melting) through these
        lessons.filter((l) => l.locked).map((l) => `<button type="button" hidden data-locked-lesson="${escapeAttr(l.id)}"></button>`).join('')
      : studentBuckets
          .filter((b) => !b.group)
          .map((b) => `<div class="lesson-tabs-scroll"><div class="lesson-tabs">${b.lessons.map(lessonTabHTML).join('')}</div></div>`)
          .join('');
    // Switch between the regular list (the default) and the Netflix films.
    // Sits beside the bonus folder button, same height. Remembered per device.
    const netflixToggleHTML =
      !editMode
        ? `<div class="vault-nf-switch">
            <span>נטפליקס</span>
            <button type="button" class="vault-nf-help" id="vaultNetflixHelp" aria-label="הסבר">?</button>
            <button type="button" class="vault-nf-sw" id="vaultNetflixToggle" role="switch" aria-checked="${netflixOn}" aria-label="תצוגת נטפליקס"><i></i></button>
            <span class="vault-nf-tip" id="vaultNetflixTip" role="status">החלק ימינה ושמאלה, לחץ על שיעור כדי להיכנס</span>
          </div>`
        : '';
    // "בונוס מומלץ" -- the one bonus the master starred, at the top of the
    // portal; then each bonus folder as a "לחץ עליי" button that opens it.
    const featuredBonusHTML = !editMode
      ? groups
          .map((g) => {
            const fl = g.featuredLessonId && lessons.find((l) => l.id === g.featuredLessonId);
            if (!fl) return '';
            return `
        <div class="vault-featured-bonus">
          <div class="vault-featured-label">★ בונוס מומלץ</div>
          <div class="lesson-tabs">${lessonTabHTML(fl)}</div>
        </div>`;
          })
          .join('')
      : '';
    const bonusBuckets = studentBuckets.filter((b) => b.group);
    const bonusButtonsHTML = bonusBuckets
      .map(({ group }) => {
        const open = openBonusGroups.has(group.id);
        return `
          <button type="button" class="vault-bonus-toggle ${open ? 'is-open' : ''}" data-bonus-group="${escapeAttr(group.id)}" aria-expanded="${open}">
            <span>${escapeHtml(group.name)} <span class="topics-filter-hint">לחץ עליי</span></span>
            <span class="vault-bonus-chevron" aria-hidden="true">▾</span>
          </button>`;
      })
      .join('');
    // One row: the bonus folder on the right, the Netflix switch on the left;
    // an opened folder's lessons appear under the whole row.
    const bonusFoldersHTML =
      bonusButtonsHTML || netflixToggleHTML
        ? `
        <div class="vault-controls">${bonusButtonsHTML}${netflixToggleHTML}</div>
        ${bonusBuckets
          .filter(({ group }) => openBonusGroups.has(group.id))
          .map(({ lessons: l }) => `<div class="lesson-tabs-scroll vault-bonus-open"><div class="lesson-tabs">${l.map(lessonTabHTML).join('')}</div></div>`)
          .join('')}`
        : '';

    const empty =
      lessons.length === 0
        ? '<div class="placeholder-badge">התוכן יתווסף בהמשך</div>'
        : !editMode && !netflixOn && visibleLessons.length === 0
          ? '<div class="placeholder-badge">אין שיעורים בנושאים שנבחרו</div>'
          : '';
    const tickerMarkup = tickerHTML(buildTickerItems({ highlights, comments: approvedComments, completedIds, editMode }));
    const editingHighlight = editingHighlightId ? highlights.find((h) => h.id === editingHighlightId) : null;
    const titleHTML = editMode ? editableField(section.id, 'title', label) : escapeHtml(label);
    const descHTML = editMode
      ? editableField(section.id, 'description', description, { multiline: true })
      : escapeHtml(description);

    // Small, editable clarification note -- this section only ("פורטל
    // תוכן הכספת"), sitting between the title and the existing description.
    // Same save mechanism as title/description (contentStore.sections,
    // editableField/wireEditableFields) -- just its own column
    // (clarification_note) so it never overwrites the real description.
    const clarificationNote =
      (sectionRecord && sectionRecord.clarificationNote) ||
      'הכספת היא לא קורס שחייבים לעבור לפי הסדר. זה פורטל תוכן חי — אפשר להיכנס לפי נושא, צורך או נקודה שאתה רוצה לחזק, ולחזור לשיעורים שוב כשצריך.';
    const clarificationHTML = editMode
      ? editableField(section.id, 'clarificationNote', clarificationNote, { multiline: true })
      : escapeHtml(clarificationNote);
    const clarificationBlockHTML =
      section.id === 'vault'
        ? `
      <div class="vault-clarification-note">
        <svg class="vault-clarification-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.4 L21 20.2 H3 Z" stroke="#ff5c5c" stroke-width="1.4" stroke-linejoin="round"/>
          <circle cx="12" cy="15.6" r="1.3" fill="#ff5c5c"/>
        </svg>
        <p class="vault-clarification-text section-desc-text">${clarificationHTML}</p>
      </div>`
        : '';

    // "מערכת סינון שיעורים" -- student-facing only, sits right below the
    // top ticker and above the lesson list (see the template below).
    const topicsFilterMarkup = !editMode && !netflixOn
      ? topicsFilterHTML(topics, { filterOn: topicsFilterOn, selectedTopicIds })
      : '';
    // Master-only topic management -- create/edit/delete topics and
    // assign lessons to them. Lives beside the other "above the lesson
    // list" management panels, closed by default like the rest.
    const editingTopic = editingTopicId ? topics.find((t) => t.id === editingTopicId) : null;
    const topicsManagerBlockHTML = editMode
      ? accordionHTML(
          'topics-manage',
          'ניהול סינון שיעורים',
          topicsManagerHTML({ topics, lessons, editing: editingTopic }),
          { isOpen: openAccordions.has('topics-manage') }
        )
      : '';
    // "חלוקה פנימית של שיעורים לסקשנים/כותרות" -- master-only, separate
    // from the topics/filter manager above (different purpose: fixed
    // display grouping, not a togglable filter).
    const editingGroup = editingGroupId ? groups.find((g) => g.id === editingGroupId) : null;
    const groupsManagerBlockHTML = editMode
      ? accordionHTML(
          'lesson-groups-manage',
          'ניהול סקשני שיעורים',
          groupsManagerHTML({ groups, lessons, editing: editingGroup }),
          { isOpen: openAccordions.has('lesson-groups-manage') }
        )
      : '';

    // "ניהול משפטים בצג העליון" -- phrases that run in the general course
    // ticker. Approval for the ticker is showInTicker alone (see
    // buildTickerItems); the lesson-link picker here is unrelated to that
    // -- it only controls whether the phrase ALSO shows in that lesson's
    // own "צידה לדרך" (see trailNotesForLesson in mountVaultLesson). A
    // modal instead of an inline accordion (list can get long -- see
    // highlightsModalOpen and its wiring below), edit mode only.
    const highlightsTriggerHTML = editMode
      ? `<button type="button" class="btn-gold small ticker-highlights-trigger" id="openHighlightsManagerBtn">ניהול משפטים בצג העליון</button>`
      : '';
    const highlightsModalHTML = editMode
      ? `
      <div class="personal-modal-overlay" id="highlightsModalOverlay" role="dialog" aria-modal="true" aria-labelledby="highlightsModalTitle" ${highlightsModalOpen ? '' : 'hidden'}>
        <div class="personal-modal-card panel-card">
          <div class="personal-modal-header">
            <h3 class="personal-block-title" id="highlightsModalTitle">ניהול משפטים בצג העליון</h3>
            <button type="button" class="personal-modal-close" id="highlightsModalClose" aria-label="סגירה">✕</button>
          </div>
          <div class="personal-modal-body">${highlightsManagerHTML({ highlights, lessons, editing: editingHighlight })}</div>
        </div>
      </div>`
      : '';

    // "הוספת שיעור חדש" -- rendered as one more row at the END of the
    // lesson list, sized like a normal lesson row when collapsed; opens
    // in place (no reload) via the same accordion mechanism as every
    // other management panel.
    const addLessonRowHTML = (group) => {
      const key = group ? `add-lesson-${group.id}` : 'add-lesson';
      return accordionHTML(
        key,
        'הוספת שיעור חדש',
        `
        <form class="add-lesson-form" data-group-id="${group ? escapeAttr(group.id) : ''}" novalidate>
          <div class="field-group">
            <label for="${key}-title">כותרת השיעור</label>
            <input type="text" id="${key}-title" class="new-lesson-title" placeholder="שם השיעור החדש">
          </div>
          <div class="form-actions"><button type="submit" class="btn-gold">הוספת שיעור</button></div>
        </form>`,
        { isOpen: openAccordions.has(key), extraCardClass: 'lesson-row-add' }
      );
    };
    const editListsHTML = editMode
      ? (() => {
          const eb = editBuckets();
          return [...eb.slice(1), eb[0]]
            .map(({ group, lessons: bucketLessons }) => {
              const header = lessonGroupHeaderHTML(group ? group.name : 'שיעורים');
              return `${header}<div class="lesson-tabs is-editing">${bucketLessons.map((l) => lessonRowManageHTML(l, group)).join('')}${addLessonRowHTML(group)}</div>`;
            })
            .join('');
        })()
      : '';

    container.innerHTML = `
      <div class="admin-page">
        <div class="admin-page-header">
          <h1 class="gold-title placeholder-title">${titleHTML}</h1>
          ${clarificationBlockHTML}
          <p class="placeholder-desc section-desc-text">${descHTML}</p>
        </div>
        ${tickerMarkup}
        ${highlightsTriggerHTML}
        ${topicsManagerBlockHTML}
        ${groupsManagerBlockHTML}
        ${featuredBonusHTML}
        ${bonusFoldersHTML}
        ${topicsFilterMarkup}
        ${empty}
        ${
          editMode
            ? editListsHTML
            : groupedLessonListHTML
        }
      </div>
      ${highlightsModalHTML}`;

    const filmsEl = container.querySelector('.vault-films');
    if (filmsEl) {
      mountVaultFilms(filmsEl, {
        films,
        state: filmState,
        split: splitLessonTitle,
        hrefFor: (lesson) => `#/${section.id}/lesson/${lesson.id}`,
        onLocked: (lesson) => [...container.querySelectorAll('button[hidden][data-locked-lesson]')].find((b) => b.dataset.lockedLesson === lesson.id)?.click(),
      });
    }
    const showNetflixTip = () => {
      const tip = container.querySelector('#vaultNetflixTip');
      if (!tip) return;
      tip.classList.add('is-shown');
      setTimeout(() => tip.classList.remove('is-shown'), 4500);
    };
    container.querySelector('#vaultNetflixHelp')?.addEventListener('click', showNetflixTip);
    container.querySelector('#vaultNetflixToggle')?.addEventListener('click', (e) => {
      localStorage.setItem('vaultNetflixView', netflixOn ? '0' : '1');
      // let the knob finish sliding before the list is redrawn
      e.currentTarget.setAttribute('aria-checked', String(!netflixOn));
      e.currentTarget.disabled = true;
      setTimeout(() => {
        if (!container.contains(e.target)) return;
        paint();
        if (!netflixOn) showNetflixTip();
      }, 260);
    });
    wireTicker(container);
    wireAccordions(container, { state: openAccordions, rerender: paint });

    wireEditableFields(container, {
      onSave: async (id, field, value) => {
        const updated = await contentStore.sections.update(id, { [field]: value });
        if (updated) sectionRecord = updated;
      },
      rerender: paint,
    });
    wireReorderButtons(container, {
      onMove: async (id, dir) => {
        // Moves stay inside the lesson's own list (regular / a group).
        const buckets = editBuckets();
        const bucket = buckets.find((b) => b.lessons.some((l) => l.id === id));
        if (!bucket) return;
        const list = bucket.lessons.slice();
        const idx = list.findIndex((l) => l.id === id);
        const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return;
        [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
        bucket.lessons = list;
        if (bucket.group) {
          // A group's display order is its linked-ids array.
          const updated = await vaultStore.groups.update(bucket.group.id, { linkedLessonIds: list.map((l) => l.id) });
          const gi = groups.findIndex((g) => g.id === bucket.group.id);
          if (updated && gi !== -1) groups[gi] = updated;
        }
        await persistOrder(buckets);
      },
      rerender: paint,
    });
    wireHighlightsManager(container, {
      store: vaultStore,
      lessons,
      highlights,
      rerender: paint,
      getEditingId: () => editingHighlightId,
      setEditingId: (v) => { editingHighlightId = v; },
    });
    // Modal open/close: background page never scrolls while it's open
    // (body overflow lock), Escape closes it, clicking the backdrop
    // closes it, and focus always lands somewhere sensible (the close
    // button on open, back on the trigger button on close) instead of
    // getting lost when paint() replaces the DOM underneath it.
    function setHighlightsModalOpen(open) {
      highlightsModalOpen = open;
      document.body.style.overflow = open ? 'hidden' : '';
      paint();
      if (open) container.querySelector('#highlightsModalClose')?.focus();
      else container.querySelector('#openHighlightsManagerBtn')?.focus();
    }
    container.querySelector('#openHighlightsManagerBtn')?.addEventListener('click', () => setHighlightsModalOpen(true));
    container.querySelector('#highlightsModalClose')?.addEventListener('click', () => setHighlightsModalOpen(false));
    const highlightsOverlayEl = container.querySelector('#highlightsModalOverlay');
    if (highlightsOverlayEl) {
      highlightsOverlayEl.addEventListener('mousedown', (e) => {
        if (e.target === highlightsOverlayEl) setHighlightsModalOpen(false);
      });
      highlightsOverlayEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setHighlightsModalOpen(false);
      });
    }
    wireTopicsFilter(container, {
      onToggle: (checked) => {
        topicsFilterOn = checked;
        if (!checked) selectedTopicIds.clear();
        paint();
      },
      onSelectTopic: (topicId) => {
        if (selectedTopicIds.has(topicId)) selectedTopicIds.delete(topicId);
        else selectedTopicIds.add(topicId);
        paint();
      },
    });
    wireTopicsManager(container, {
      store: vaultStore,
      lessons,
      topics,
      rerender: paint,
      getEditingId: () => editingTopicId,
      setEditingId: (v) => { editingTopicId = v; },
    });
    wireGroupsManager(container, {
      store: vaultStore,
      lessons,
      groups,
      rerender: paint,
      getEditingId: () => editingGroupId,
      setEditingId: (v) => { editingGroupId = v; },
    });

    wireLockedTabs(container, lessons, {
      sectionId: 'vault',
      store: vaultStore,
      onMelted: (full) => {
        const i = lessons.findIndex((l) => l.id === full.id);
        if (i !== -1) lessons[i] = { ...full, justMelted: true };
        paint();
      },
    });
    wireUnlockForms(container, { store: vaultStore, lessons, setEditing: (v) => { editingUnlockId = v; }, rerender: paint });

    container.querySelectorAll('[data-bonus-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.bonusGroup;
        if (openBonusGroups.has(id)) openBonusGroups.delete(id);
        else openBonusGroups.add(id);
        paint();
      });
    });

    // Each list's own add form drops the new lesson straight at the end
    // of THAT list -- no dragging it above the bonuses anymore.
    container.querySelectorAll('.add-lesson-form').forEach((addForm) => {
      addForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = addForm.querySelector('.new-lesson-title').value.trim();
        if (!title) return;
        const created = await vaultStore.lessons.create({ title });
        if (created) {
          lessons.push(created);
          const groupId = addForm.dataset.groupId;
          const gi = groupId ? groups.findIndex((g) => g.id === groupId) : -1;
          if (gi !== -1) {
            const ids = [...(groups[gi].linkedLessonIds || []), created.id];
            const updated = await vaultStore.groups.update(groupId, { linkedLessonIds: ids });
            if (updated) groups[gi] = updated;
          }
          await persistOrder(editBuckets());
        }
        paint();
      });
    });

    container.querySelectorAll('[data-lesson-action]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.lessonId;
        const action = btn.dataset.lessonAction;
        if (action === 'edit-unlock') {
          editingUnlockId = id;
          paint();
        } else if (action === 'feature') {
          const gi = groups.findIndex((g) => g.id === btn.dataset.groupId);
          if (gi === -1) return;
          const next = groups[gi].featuredLessonId === id ? null : id;
          const updated = await vaultStore.groups.update(groups[gi].id, { featuredLessonId: next });
          if (updated) groups[gi] = updated;
          paint();
        } else if (action === 'edit-title') {
          editingLessonTitleId = id;
          paint();
        } else if (action === 'toggle-active') {
          const current = lessons.find((l) => l.id === id);
          if (!current) return;
          const updated = await vaultStore.lessons.update(id, { isActive: !current.isActive });
          if (updated) {
            const idx = lessons.findIndex((l) => l.id === id);
            if (idx !== -1) lessons[idx] = updated;
          }
          paint();
        } else if (action === 'delete') {
          if (window.confirm('למחוק את השיעור? כל התגובות המשויכות אליו יימחקו גם הן.')) {
            await vaultStore.lessons.remove(id);
            await commentsStore.removeByLessonId(id);
            lessons = lessons.filter((l) => l.id !== id);
            paint();
          }
        }
      });
    });

    container.querySelectorAll('.lesson-row-title-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = form.dataset.lessonId;
        const value = form.querySelector('.editable-input').value.trim();
        if (value) {
          const updated = await vaultStore.lessons.update(id, { title: value });
          if (updated) {
            const idx = lessons.findIndex((l) => l.id === id);
            if (idx !== -1) lessons[idx] = updated;
          }
        }
        editingLessonTitleId = null;
        paint();
      });
    });
    container.querySelectorAll('[data-cancel-title-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingLessonTitleId = null;
        paint();
      });
    });
  }

  await loadData();
  paint();
}

export async function mountVaultLesson(container, section, lesson, session) {
  // Which collapsible management panels are open -- kept across re-renders.
  const openAccordions = new Set();
  // Which "צידה לדרך" phrase (if any) the master is currently editing.
  let editingTrailId = null;
  // Whether the video-link form is currently open -- local UI state only,
  // never touches the network by itself.
  let editingEmbed = false;

  // Local state -- fetched once by loadData(), then patched in place.
  let record = null;
  let comments = [];
  let freshLesson = lesson;
  let highlights = [];
  let journalSavedKeys = new Set();

  async function loadData() {
    const editMode = auth.isEditMode();
    const [r, c, freshLessonRaw, hl, savedKeys] = await Promise.all([
      progressStore.getForLesson(session.id, lesson.id),
      commentsStore.getByLessonId(lesson.id),
      vaultStore.lessons.getById(lesson.id),
      editMode ? vaultStore.highlights.getAll() : vaultStore.highlights.getActive(),
      journalStore.getSavedKeys(session.id),
    ]);
    record = r;
    comments = c;
    freshLesson = freshLessonRaw || lesson;
    highlights = hl;
    journalSavedKeys = savedKeys;
  }

  function paint() {
    const editMode = auth.isEditMode();
    const isCompleted = !!(record && record.isCompleted);
    // "צידה לדרך" -- notes/phrases scoped to THIS lesson only. Same
    // underlying rows as the general ticker manager (mountVaultHome), just
    // filtered to this lesson id; editing here never touches any other
    // lesson's links (see wireTrailManager in insightsTicker.js).
    const trailItems = trailNotesForLesson(highlights, freshLesson.id);
    const approvedComments = comments.filter((c) => c.status === 'approved');

    const commentsHTML = approvedComments.length
      ? approvedComments
          .map(
            (c) => `
        <div class="comment-item">
          <span class="comment-author">${escapeHtml(c.displayName)}</span>
          <p class="comment-text">${escapeHtml(c.text)}</p>
        </div>`
          )
          .join('')
      : '<p class="placeholder-desc">אין עדיין תגובות מאושרות לשיעור זה.</p>';

    const titleHTML = editMode ? editableField(freshLesson.id, 'title', freshLesson.title) : escapeHtml(freshLesson.title);
    const descriptionMode = freshLesson.descriptionMode === 'popup' ? 'popup' : 'inline';
    const showInlineDesc = editMode || descriptionMode === 'inline';
    const descHTML = editMode
      ? editableField(freshLesson.id, 'description', freshLesson.description, { multiline: true })
      : escapeHtml(freshLesson.description);
    // Clear, dedicated video-link control (Spotlightr / any embed URL) --
    // a visible button rather than a hidden pencil, toggled locally with
    // no reload.
    const embedManageHTML = editMode
      ? editingEmbed
        ? `
        <div class="lesson-embed-manage">
          <form id="embedForm" novalidate>
            <div class="field-group">
              <label for="embedUrlInput">קישור וידאו (Spotlightr / embed link)</label>
              <input type="text" id="embedUrlInput" placeholder="הדבק כאן קישור embed" value="${escapeAttr(freshLesson.embedUrl || '')}">
            </div>
            <div class="form-actions">
              <button type="submit" class="btn-gold">שמירת קישור</button>
              <button type="button" class="btn-ghost small" id="embedCancelBtn">ביטול</button>
            </div>
          </form>
        </div>`
        : `
        <div class="lesson-embed-manage">
          <button type="button" class="btn-ghost small" id="embedEditToggle">${freshLesson.embedUrl ? 'ערוך קישור וידאו' : 'הוסף קישור וידאו'}</button>
        </div>`
      : '';
    const hintHTML = editMode
      ? `<p class="lesson-embed-edit">משפט/הנחיה קצרה: ${editableField(freshLesson.id, 'hintText', freshLesson.hintText || '(לא הוגדר)')}</p>`
      : freshLesson.hintText
        ? `<p class="lesson-hint">${escapeHtml(freshLesson.hintText)}</p>`
        : '';
    const descModeRowHTML = editMode
      ? `
      <div class="desc-mode-row">
        <span class="desc-mode-label">תצוגת תיאור:</span>
        <button type="button" class="btn-ghost small ${descriptionMode === 'inline' ? 'is-active-mode' : ''}" data-desc-mode="inline">קבוע מתחת לשיעור</button>
        <button type="button" class="btn-ghost small ${descriptionMode === 'popup' ? 'is-active-mode' : ''}" data-desc-mode="popup">קופץ לפני הצפייה</button>
      </div>`
      : '';

    const seenKey = `vault_desc_seen_${freshLesson.id}`;
    const showPopup =
      !editMode && descriptionMode === 'popup' && freshLesson.description && !sessionStorage.getItem(seenKey);
    const popupHTML = showPopup
      ? `
      <div class="desc-modal-overlay" id="descModalOverlay">
        <div class="desc-modal-card panel-card">
          <p class="lesson-text">${escapeHtml(freshLesson.description)}</p>
          <button type="button" class="btn-gold" id="descModalClose">המשך לצפייה</button>
        </div>
      </div>`
      : '';

    const commentModerationHTML = editMode
      ? accordionHTML('comment-moderation', 'ניהול תגובות לשיעור', moderationHTML(comments), {
          isOpen: openAccordions.has('comment-moderation'),
          badgeCount: comments.filter((c) => c.status === 'pending').length,
        })
      : '';

    const trailNotesBlockHTML = trailNotesHTML(trailItems, { lessonId: freshLesson.id, savedKeys: journalSavedKeys });
    const trailManagerBlockHTML = editMode
      ? accordionHTML(
          'trail-notes-manage',
          'ניהול צידה לדרך',
          trailManagerHTML(trailItems, editingTrailId ? trailItems.find((t) => t.id === editingTrailId) : null),
          { isOpen: openAccordions.has('trail-notes-manage') }
        )
      : '';

    const thumbManagerBlockHTML = editMode
      ? accordionHTML(
          'lesson-thumb-manage',
          'ערוך תמונת שיעור',
          `<div class="lesson-thumb-manage">
            ${freshLesson.thumbUrl
              ? `<img class="lesson-thumb-preview" src="${escapeAttr(freshLesson.thumbUrl)}" alt="">`
              : '<p class="lesson-thumb-empty">אין עדיין תמונה לשיעור הזה</p>'}
            <div class="lesson-thumb-actions">
              <button type="button" class="btn-gold" id="lessonThumbUpload">${freshLesson.thumbUrl ? 'החלפת תמונה' : 'העלאת תמונה'}</button>
              ${freshLesson.thumbUrl ? '<button type="button" class="btn-ghost danger" id="lessonThumbClear">הסרת תמונה</button>' : ''}
            </div>
            <p class="lesson-thumb-empty">הכי טוב תמונה ריבועית. תמונה אחרת תישמר שלמה, עם רקע מטושטש בצדדים.</p>
            <p class="lesson-thumb-status" id="lessonThumbStatus"></p>
          </div>`,
          { isOpen: openAccordions.has('lesson-thumb-manage') }
        )
      : '';

    container.innerHTML = `
      ${backButtonHTML()}
      <div class="admin-page">
        ${trailNotesBlockHTML}
        ${trailManagerBlockHTML}
        ${thumbManagerBlockHTML}
        <div class="panel-card lesson-panel">
          <div class="lesson-page-title">
            <h1 class="gold-title lesson-title-heading">${titleHTML}</h1>
          </div>
          ${embedHTML(freshLesson.embedUrl)}
          ${embedManageHTML}
          ${hintHTML}
          ${descModeRowHTML}
          ${showInlineDesc ? `<p class="lesson-text">${descHTML}</p>` : ''}
          <button type="button" class="watch-btn ${isCompleted ? 'completed' : ''}" id="watchedBtn">
            ${isCompleted ? 'צפית בשיעור ✓ (לחיצה לביטול)' : 'צפיתי בשיעור'}
          </button>
        </div>

        <div class="panel-card comments-panel">
          <h2 class="form-title">תגובות</h2>
          <div class="comment-list">${commentsHTML}</div>
          <form id="commentForm" class="comment-form-compact" novalidate>
            <textarea id="commentText" rows="2" placeholder="כתבו תגובה..."></textarea>
            <div class="error-msg" id="commentError" role="alert"></div>
            <div class="comment-status" id="commentStatus"></div>
            <button type="submit" class="btn-gold small">שלח הערה</button>
          </form>
        </div>

        ${commentModerationHTML}
      </div>
      ${popupHTML}`;

    // Student-facing action -- reloads via the page's own async render()
    // path deliberately (out of scope for the master-actions-stay-local
    // requirement; this already worked correctly and isn't touched).
    container.querySelector('#watchedBtn').addEventListener('click', async () => {
      await progressStore.toggleCompleted(session.id, lesson.id);
      record = await progressStore.getForLesson(session.id, lesson.id);
      paint();
    });

    const overlay = container.querySelector('#descModalOverlay');
    if (overlay) {
      container.querySelector('#descModalClose').addEventListener('click', () => {
        sessionStorage.setItem(seenKey, '1');
        overlay.remove();
      });
    }

    container.querySelectorAll('[data-desc-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const updated = await vaultStore.lessons.update(freshLesson.id, { descriptionMode: btn.dataset.descMode });
        if (updated) freshLesson = updated;
        paint();
      });
    });

    const embedToggleBtn = container.querySelector('#embedEditToggle');
    if (embedToggleBtn) {
      embedToggleBtn.addEventListener('click', () => {
        editingEmbed = true;
        paint();
      });
    }
    const embedCancelBtn = container.querySelector('#embedCancelBtn');
    if (embedCancelBtn) {
      embedCancelBtn.addEventListener('click', () => {
        editingEmbed = false;
        paint();
      });
    }
    const embedForm = container.querySelector('#embedForm');
    if (embedForm) {
      embedForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const value = container.querySelector('#embedUrlInput').value.trim();
        const updated = await vaultStore.lessons.update(freshLesson.id, { embedUrl: value });
        if (updated) freshLesson = updated;
        editingEmbed = false;
        paint();
      });
    }

    const form = container.querySelector('#commentForm');
    const errorEl = container.querySelector('#commentError');
    const statusEl = container.querySelector('#commentStatus');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const textarea = container.querySelector('#commentText');
      const text = textarea.value.trim();

      errorEl.textContent = '';
      errorEl.classList.remove('show');

      if (!text) {
        errorEl.textContent = 'יש לכתוב הערה לפני השליחה.';
        errorEl.classList.add('show');
        return;
      }

      const created = await commentsStore.create({
        lessonId: lesson.id,
        userId: session.id,
        displayName: firstName(session.fullName || session.username),
        text,
      });
      if (created) comments.push(created);

      textarea.value = '';
      statusEl.textContent = 'ההערה נשלחה וממתינה לאישור';
    });

    wireEditableFields(container, {
      onSave: async (id, field, value) => {
        const updated = await vaultStore.lessons.update(id, { [field]: value });
        if (updated) freshLesson = updated;
      },
      rerender: paint,
    });
    wireModeration(container, { comments, rerender: paint });
    wireTrailManager(container, {
      store: vaultStore,
      lessonId: freshLesson.id,
      highlights,
      rerender: paint,
      getEditingId: () => editingTrailId,
      setEditingId: (v) => { editingTrailId = v; },
    });
    const thumbUploadBtn = container.querySelector('#lessonThumbUpload');
    if (thumbUploadBtn) {
      thumbUploadBtn.addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.addEventListener('change', async () => {
          const file = input.files && input.files[0];
          if (!file) return;
          const status = container.querySelector('#lessonThumbStatus');
          thumbUploadBtn.disabled = true;
          if (status) status.textContent = 'מעלה תמונה...';
          const updated = await vaultStore.lessons.setThumb(freshLesson.id, file);
          if (updated) {
            freshLesson = { ...freshLesson, thumbUrl: updated.thumbUrl };
            openAccordions.add('lesson-thumb-manage');
            paint();
          } else {
            thumbUploadBtn.disabled = false;
            if (status) status.textContent = 'העלאת התמונה נכשלה, נסה שוב';
          }
        });
        input.click();
      });
    }
    const thumbClearBtn = container.querySelector('#lessonThumbClear');
    if (thumbClearBtn) {
      thumbClearBtn.addEventListener('click', async () => {
        thumbClearBtn.disabled = true;
        const updated = await vaultStore.lessons.clearThumb(freshLesson.id);
        if (updated) freshLesson = { ...freshLesson, thumbUrl: '' };
        openAccordions.add('lesson-thumb-manage');
        paint();
      });
    }
    wireAccordions(container, { state: openAccordions, rerender: paint });
    wireTrailNotesJournalSave(container, { journalStore, session, sectionId: 'vault', lessonId: freshLesson.id });
    wireTrailExpand(container);
    wirePageBackButton(container);
  }

  progressStore.recordVisit(session.id, lesson.id);
  await loadData();
  paint();
}

// Pure/sync -- `comments` is the caller's already-fetched full list (every
// status, master-only).
function moderationHTML(comments) {
  const rows = comments
    .map(
      (c) => `
      <tr data-id="${c.id}">
        <td>${escapeHtml(c.displayName)}</td>
        <td>${escapeHtml(c.text)}</td>
        <td><span class="badge ${STATUS_BADGE[c.status]}">${STATUS_LABELS[c.status]}</span></td>
        <td class="actions-cell">
          ${c.status !== 'approved' ? '<button type="button" class="btn-ghost small" data-comment-action="approve">אישור</button>' : ''}
          ${c.status !== 'hidden' ? '<button type="button" class="btn-ghost small" data-comment-action="hide">הסתרה</button>' : ''}
          <button type="button" class="btn-ghost small danger" data-comment-action="delete">מחיקה</button>
        </td>
      </tr>`
    )
    .join('');

  return `
    <div class="table-scroll">
      <table class="users-table">
        <thead><tr><th>משתמש</th><th>הערה</th><th>סטטוס</th><th>פעולות</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">אין עדיין הערות לשיעור זה.</td></tr>'}</tbody>
      </table>
    </div>`;
}

// `comments` is the caller's own local array, patched in place -- see the
// note on wireHighlightsManager in insightsTicker.js for why.
function wireModeration(container, { comments, rerender }) {
  function patch(id, updated) {
    if (!updated) return;
    const idx = comments.findIndex((c) => c.id === id);
    if (idx !== -1) comments[idx] = updated;
  }

  container.querySelectorAll('[data-comment-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('tr').dataset.id;
      const action = btn.dataset.commentAction;
      if (action === 'approve') patch(id, await commentsStore.approve(id));
      else if (action === 'hide') patch(id, await commentsStore.hide(id));
      else if (action === 'delete') {
        if (!window.confirm('למחוק את ההערה?')) return;
        await commentsStore.remove(id);
        const idx = comments.findIndex((c) => c.id === id);
        if (idx !== -1) comments.splice(idx, 1);
      }
      await rerender();
    });
  });
}
