// The two feedback pieces on a vault lesson page:
// - "דרג את השיעור": five diamonds, next to the "צפיתי בשיעור" button.
// - the chat box: every comment and the writing field inside ONE box.
// Both repaint only themselves, so the lesson's video never reloads.

function escapeHtml(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The round cut diamond from the landing page.
const GEM = '<img src="assets/rating/diamond.webp" alt="" width="112" height="112" draggable="false">';

const own = (ratings, userId) => (ratings.find((r) => r.userId === userId) || {}).rating || 0;
// How much of diamond `n` is lit for a value like 4.75 (shown in quarters).
const fill = (value, n) => Math.max(0, Math.min(1, Math.round(value * 4) / 4 - n + 1));
const openLabel = (mine) => (mine ? `הדירוג שלך: ${mine}` : 'דרג את השיעור');
const summaryText = (ratings) => {
  const n = ratings.length;
  if (!n) return 'עוד אין דירוגים';
  const avg = (ratings.reduce((sum, r) => sum + r.rating, 0) / n).toFixed(1);
  return `ממוצע ${avg} · ${n === 1 ? 'דירוג אחד' : `${n} דירוגים`}`;
};

// Two looks in one place: at rest the diamonds show the lesson's average (never
// how many voted); after a tap they become the user's own choice, 1 to 5.
export function ratingHTML({ ratings, average, userId, enabled, open, showSummary }) {
  const mine = own(ratings, userId);
  const value = open ? mine : average || 0;
  const gems = [1, 2, 3, 4, 5]
    .map(
      (n) => `<button type="button" class="gem" data-gem="${n}" style="--fill:${fill(value, n)}" aria-label="${n} מתוך 5 יהלומים">
        <span class="gem-off">${GEM}</span><span class="gem-lit">${GEM}</span></button>`
    )
    .join('');
  return `
    <div class="lesson-rate${open ? ' is-picking' : ''}${average ? ' has-average' : ''}" id="lessonRate">
      <button type="button" class="rate-open" id="rateOpen" ${enabled || mine ? '' : 'disabled title="אפשר לדרג אחרי הצפייה"'}>${openLabel(mine)}</button>
      <div class="rate-gems" id="rateGems" role="group" aria-label="${average ? `ממוצע ${average} מתוך 5 יהלומים` : 'דירוג השיעור'}">${gems}</div>
      ${showSummary ? `<span class="rate-summary" id="rateSummary">${summaryText(ratings)}</span>` : ''}
    </div>`;
}

export function wireRating(container, { getState, userId, setOpen, save }) {
  const box = container.querySelector('#lessonRate');
  if (!box) return;
  const gems = [...box.querySelectorAll('.gem')];
  const openBtn = box.querySelector('#rateOpen');
  const light = (value) => gems.forEach((g, i) => g.style.setProperty('--fill', fill(value, i + 1)));
  let busy = false;
  let timer = 0;

  function rest() {
    const { ratings, average } = getState();
    setOpen(false);
    box.classList.remove('is-picking', 'just-rated');
    box.classList.toggle('has-average', !!average);
    openBtn.textContent = openLabel(own(ratings, userId));
    light(average || 0);
    box.querySelector('#rateGems').setAttribute('aria-label', average ? `ממוצע ${average} מתוך 5 יהלומים` : 'דירוג השיעור');
    const summary = box.querySelector('#rateSummary');
    if (summary) summary.textContent = summaryText(ratings);
  }
  function pick() {
    clearTimeout(timer);
    setOpen(true);
    box.classList.add('is-picking');
    light(own(getState().ratings, userId));
  }
  openBtn.addEventListener('click', () => (box.classList.contains('is-picking') && getState().average ? rest() : pick()));
  gems.forEach((gem) =>
    gem.addEventListener('click', async () => {
      if (busy || openBtn.disabled) return;
      if (!box.classList.contains('is-picking')) { pick(); return; } // the first tap only opens
      busy = true;
      clearTimeout(timer);
      light(Number(gem.dataset.gem));
      box.classList.remove('just-rated');
      void box.offsetWidth;
      box.classList.add('just-rated');
      const ok = await save(Number(gem.dataset.gem));
      busy = false;
      if (ok) timer = setTimeout(rest, 900); // a beat on the user's own choice, then the average
      else light(own(getState().ratings, userId));
    })
  );
}

function messagesHTML(comments, canDelete) {
  if (!comments.length) return '<p class="chat-empty">עוד אין תגובות. אפשר להיות הראשון.</p>';
  const byId = new Map(comments.map((c) => [c.id, c]));
  return comments
    .map((c) => {
      const to = c.replyTo && byId.get(c.replyTo);
      return `
      <div class="chat-msg" data-id="${escapeHtml(c.id)}">
        <div class="chat-top">
          <span class="chat-name">${escapeHtml(c.displayName)}</span>
          <span class="chat-actions">
            <button type="button" class="chat-reply" aria-label="הגב ל${escapeHtml(c.displayName)}">הגב</button>
            ${canDelete ? '<button type="button" class="chat-delete">מחק</button>' : ''}
          </span>
        </div>
        ${to ? `<span class="chat-quote">בתגובה ל${escapeHtml(to.displayName)}: ${escapeHtml(to.text)}</span>` : ''}
        <span class="chat-text">${escapeHtml(c.text)}</span>
      </div>`;
    })
    .join('');
}

export function chatHTML(comments, { canDelete }) {
  return `
    <section class="panel-card lesson-chat" id="lessonChat" aria-label="תגובות לשיעור">
      <div class="chat-list" id="chatList">${messagesHTML(comments, canDelete)}</div>
      <form class="chat-write" id="chatForm" novalidate>
        <div class="chat-replying" id="chatReplying" hidden><span></span><button type="button" aria-label="ביטול התגובה לאדם">✕</button></div>
        <textarea id="chatInput" rows="1" maxlength="1000" placeholder="כתוב תגובה..." aria-label="כתיבת תגובה"></textarea>
        <button type="submit" class="chat-send">שלח</button>
      </form>
      <p class="chat-error" id="chatError" role="alert" hidden></p>
    </section>`;
}

// `comments` is the page's own array, patched in place.
export function wireChat(container, { comments, canDelete, send, remove, reload }) {
  const box = container.querySelector('#lessonChat');
  if (!box) return;
  const list = box.querySelector('#chatList');
  const input = box.querySelector('#chatInput');
  const error = box.querySelector('#chatError');
  const replying = box.querySelector('#chatReplying');
  let replyTo = null;
  function setReply(comment) {
    replyTo = comment ? comment.id : null;
    replying.hidden = !comment;
    replying.firstElementChild.textContent = comment ? `בתגובה ל${comment.displayName}` : '';
  }
  replying.querySelector('button').addEventListener('click', () => { setReply(null); input.focus(); });
  const toEnd = () => { list.scrollTop = list.scrollHeight; };

  function repaint() {
    list.innerHTML = messagesHTML(comments, canDelete);
  }
  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight + 2, 150)}px`;
  }
  function fail(text) {
    error.textContent = text;
    error.hidden = !text;
  }
  toEnd();

  input.addEventListener('focus', () => box.classList.add('is-writing'));
  input.addEventListener('blur', () => { if (!input.value.trim() && !replyTo) box.classList.remove('is-writing'); });
  input.addEventListener('input', grow);

  let busy = false;
  box.querySelector('#chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    if (busy) return;
    busy = true;
    box.classList.add('is-sending');
    fail('');
    const created = await send(text, replyTo);
    busy = false;
    box.classList.remove('is-sending');
    if (!created) { fail('התגובה לא נשלחה. נסה שוב.'); return; } // the text stays in the field
    comments.push(created);
    setReply(null);
    input.value = '';
    grow();
    input.blur();
    box.classList.remove('is-writing');
    repaint();
    toEnd();
  });

  list.addEventListener('click', async (e) => {
    // a tap on a comment shows "הגב" beside it; a tap on "הגב" opens the field
    const msg = e.target.closest('.chat-msg');
    if (msg && e.target.closest('.chat-reply')) {
      setReply(comments.find((c) => c.id === msg.dataset.id));
      box.classList.add('is-writing');
      input.focus();
      return;
    }
    const btn = e.target.closest('.chat-delete');
    if (msg && !btn) {
      const was = msg.classList.contains('is-picked');
      list.querySelectorAll('.is-picked').forEach((m) => m.classList.remove('is-picked'));
      msg.classList.toggle('is-picked', !was);
      return;
    }
    if (!btn || !window.confirm('למחוק את התגובה?')) return;
    const { id } = btn.closest('.chat-msg').dataset;
    btn.disabled = true;
    if (!(await remove(id))) { btn.disabled = false; fail('המחיקה לא הצליחה. נסה שוב.'); return; }
    const i = comments.findIndex((c) => c.id === id);
    if (i !== -1) comments.splice(i, 1);
    if (replyTo === id) setReply(null);
    repaint();
  });

  // The page opened from memory and something newer arrived (see dashboard.js).
  window.addEventListener('hk:fresh', async function fresh() {
    window.removeEventListener('hk:fresh', fresh);
    if (!box.isConnected) return;
    const latest = await reload();
    if (!box.isConnected || (!latest.length && comments.length > 1)) return;
    comments.splice(0, comments.length, ...latest);
    repaint();
    toEnd();
  });
}
