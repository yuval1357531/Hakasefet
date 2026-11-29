// First-visit hints on the personal page, the same idea as the "לחץ לפתיחת
// תפריט" arrow: a small bubble with an arrow pointing at the thing, and
// "הבנתי". One at a time (the path first, then the lever); once a hint is
// closed it never comes back (per account, on this device).

const HINTS = [
  {
    key: 'path',
    find: (root) => root.querySelector('#burnCard.is-invite .burn-start'),
    host: (el) => el.closest('#burnCard'),
    place: 'side',
    text: 'התחייבות למסלול. התחייבות לשינוי.',
  },
  {
    key: 'lever',
    find: (root) => root.querySelector('#leverBtn'),
    host: (el) => el.closest('.streak-wrap'),
    place: 'below',
    text: 'הורד את הידית כדי לשמור על הרצף ולקבל דיוק יומי',
  },
];

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6"/></svg>';

const seenKey = (uid, key) => `hk_hint_${key}_${uid}`;
const isSeen = (uid, key) => { try { return localStorage.getItem(seenKey(uid, key)) === '1'; } catch (e) { return true; } };
const markSeen = (uid, key) => { try { localStorage.setItem(seenKey(uid, key), '1'); } catch (e) { /* ignore */ } };

export function showFirstHints(root, uid) {
  if (!root || root.querySelector('.first-hint')) return;
  for (const h of HINTS) {
    if (isSeen(uid, h.key)) continue;
    const anchor = h.find(root);
    const host = anchor && h.host(anchor);
    if (!host || !anchor.offsetParent) continue;
    const tip = document.createElement('div');
    tip.className = `first-hint is-${h.place}`;
    tip.innerHTML = `
      <span class="first-hint-arrow">${ARROW}</span>
      <div class="first-hint-body">
        <span class="first-hint-text">${h.text}</span>
        <button type="button" class="first-hint-ok">הבנתי</button>
      </div>`;
    tip.querySelector('.first-hint-ok').addEventListener('click', (e) => {
      e.stopPropagation();
      markSeen(uid, h.key);
      tip.remove();
      showFirstHints(root, uid); // the next one, if any
    });
    host.appendChild(tip);
    return;
  }
}
