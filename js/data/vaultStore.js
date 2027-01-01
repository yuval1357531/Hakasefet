// Data layer for the "הכספת" section's lesson list. Same flat lesson
// engine shape as data/freedomStore.js's lessons API, now backed by the
// Supabase 'vault_lessons' table. Also owns the section's admin-authored
// ticker phrases ('vault_highlights'), which are blended with approved
// student comments in the top ticker (see pages/vaultSection.js).

import { supabase } from '../supabaseClient.js';

function toLesson(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    embedUrl: row.embed_url,
    hintText: row.hint_text,
    descriptionMode: row.description_mode,
    order: row.order,
    isActive: row.is_active,
    unlockStreak: row.unlock_streak ?? null,
    thumbUrl: row.thumb_url || '',
  };
}

function toHighlight(row) {
  return {
    id: row.id,
    text: row.text,
    order: row.order,
    isActive: row.is_active,
    linkedLessonIds: row.linked_lesson_ids || [],
    depthLevel: row.depth_level || 'basic',
    showInTicker: row.show_in_ticker !== false,
    mediaUrl: row.media_url || '',
    description: row.description || '',
  };
}

// Lesson topics (מערכת סינון שיעורים) -- a topic just carries the array of
// lesson ids it applies to, same "linked_lesson_ids on the many side"
// shape vault_highlights already uses for its own lesson links, so no new
// join-table pattern is introduced.
function toTopic(row) {
  return {
    id: row.id,
    name: row.name,
    order: row.order,
    linkedLessonIds: row.linked_lesson_ids || [],
    // vault_lesson_groups only (topics have no such column -> null).
    featuredLessonId: row.featured_lesson_id ?? null,
  };
}

function makeId(prefix) {
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Upload hardening (VibeSec): only these types, up to this size, are ever
// handed to storage -- blocks html/svg/js/executables and unbounded sizes
// regardless of what the browser's file picker allowed through. The
// 'trail-media' bucket itself also carries its own matching
// file_size_limit=50MB (set directly on storage.buckets), so this JS
// check and the server-side one agree.
const ALLOWED_TRAIL_MEDIA_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf',
];
const MAX_TRAIL_MEDIA_BYTES = 50 * 1024 * 1024; // 50MB

// Strips characters that can break a storage object key/URL (#, %, ?, /, \,
// whitespace, emoji/non-ASCII) while keeping the real extension -- the
// object path never needs to show the original human filename, so this
// never needs to be reversible.
function sanitizeFileName(name) {
  const raw = String(name || 'file');
  const dot = raw.lastIndexOf('.');
  const hasExt = dot > 0 && raw.length - dot <= 8;
  const ext = hasExt ? raw.slice(dot + 1).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) : '';
  const base = (hasExt ? raw.slice(0, dot) : raw)
    .normalize('NFKD')
    .replace(/[^\w-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return (base || 'file') + (ext ? '.' + ext.toLowerCase() : '');
}

async function uploadViaStandard(file, path) {
  const { error } = await supabase.storage.from('trail-media').upload(path, file);
  if (error) return { reason: 'upload_failed', message: error.message };
  return { reason: null };
}

// A trail note's media is a real uploaded file (image/video/document),
// stored in the now-PRIVATE 'trail-media' bucket. The DB column keeps
// storing the same public-URL-shaped string it always has (so no data
// migration is needed for existing rows) -- but since the bucket is no
// longer public, that stored string is only ever used as a stable KEY to
// derive the object path (trailMediaPath), never fetched directly. Actual
// display always goes through a freshly-minted signed URL (see
// resolveTrailMediaUrl in highlightsApi.getAll below), scoped by the same
// RLS this section's highlights already enforce.
//
// Returns { url, reason, message } instead of a plain url-or-null -- a
// silent null used to be indistinguishable between "file too big", "wrong
// type", and "the actual Supabase upload failed", which is exactly why a
// failed upload used to leave the master with no error and no clue why
// (see the diagnosis this fixes). `reason` is null on success, else one of
// 'invalid_type' | 'too_large' | 'upload_failed'.
async function uploadTrailMedia(file) {
  if (!file) return { url: null, reason: null };
  if (!ALLOWED_TRAIL_MEDIA_TYPES.includes(file.type)) return { url: null, reason: 'invalid_type' };
  if (file.size > MAX_TRAIL_MEDIA_BYTES) return { url: null, reason: 'too_large' };
  const path = `${makeId('trail')}-${sanitizeFileName(file.name)}`;
  const result = await uploadViaStandard(file, path);
  if (result.reason) return { url: null, reason: result.reason, message: result.message };
  const { data } = supabase.storage.from('trail-media').getPublicUrl(path);
  if (!data?.publicUrl) return { url: null, reason: 'upload_failed' };
  return { url: data.publicUrl, reason: null };
}

function trailMediaPath(url) {
  const marker = '/trail-media/';
  const idx = (url || '').indexOf(marker);
  return idx === -1 ? null : decodeURIComponent(url.slice(idx + marker.length));
}

// Turns a stored (public-URL-shaped) media reference into a short-lived
// signed URL -- the bucket itself is private now, so the old permanent
// public URL no longer resolves to anything on its own. 10-minute expiry,
// matching focus-attachments/bot-knowledge's own signed-URL convention.
// Storage RLS ("trail media readable with section permission") re-checks
// this exact section's permission before issuing the signed URL, so this
// is never a way to reach media the caller isn't otherwise allowed to see.
async function resolveTrailMediaUrl(url) {
  const path = trailMediaPath(url);
  if (!path) return url || '';
  const { data, error } = await supabase.storage.from('trail-media').createSignedUrl(path, 600);
  if (error || !data?.signedUrl) return '';
  return data.signedUrl;
}

// Cleans up the storage object behind a highlight's current media before
// it's replaced or cleared, so re-uploading/removing never leaks orphaned
// files in the bucket.
async function removeTrailMediaFor(id) {
  const { data } = await supabase.from('vault_highlights').select('media_url').eq('id', id).maybeSingle();
  const path = data && trailMediaPath(data.media_url);
  if (path) await supabase.storage.from('trail-media').remove([path]);
}

async function reorder(table, id, direction) {
  const { data, error } = await supabase.from(table).select('*');
  if (error || !data) return;
  const sorted = data.slice().sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((r) => r.id === id);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx === -1 || swapIdx < 0 || swapIdx >= sorted.length) return;
  const a = sorted[idx];
  const b = sorted[swapIdx];
  await supabase.from(table).update({ order: b.order }).eq('id', a.id);
  await supabase.from(table).update({ order: a.order }).eq('id', b.id);
}


// Lesson thumbnails: shrunk in the browser to a ~480px-wide WebP (about
// 30-60KB) before upload, stored in the PUBLIC 'lesson-thumbs' bucket
// (images only, 1MB cap, master-only write via storage RLS) so every
// student loads them straight from the CDN with no signed-URL round trip.
async function shrinkToWebp(file, size = 480) {
  // Always a square (the one format every view uses) and NEVER cropped: a
  // picture that isn't square is kept whole, over a blurred, darkened copy of
  // itself. WebP -- or JPEG on phones whose browser can't encode WebP (iOS
  // Safari silently returns a huge PNG otherwise).
  const bmp = await createImageBitmap(file);
  const long = Math.max(bmp.width, bmp.height);
  const out = Math.min(size, long);
  const c = document.createElement('canvas');
  c.width = out;
  c.height = out;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (bmp.width !== bmp.height) {
    // tiny copy stretched up = a blur that works in every browser
    const side = Math.min(bmp.width, bmp.height);
    const tiny = document.createElement('canvas');
    tiny.width = 12;
    tiny.height = 12;
    tiny.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 12, 12);
    ctx.drawImage(tiny, 0, 0, out, out);
    ctx.fillStyle = 'rgba(5, 8, 15, 0.45)';
    ctx.fillRect(0, 0, out, out);
  }
  const w = (bmp.width / long) * out;
  const h = (bmp.height / long) * out;
  ctx.drawImage(bmp, (out - w) / 2, (out - h) / 2, w, h);
  bmp.close && bmp.close();
  const enc = (type, q) => new Promise((res) => c.toBlob(res, type, q));
  let blob = await enc('image/webp', 0.78);
  if (!blob || blob.type !== 'image/webp') blob = await enc('image/jpeg', 0.8);
  return blob;
}

function thumbPath(url) {
  const marker = '/lesson-thumbs/';
  const idx = (url || '').indexOf(marker);
  return idx === -1 ? null : decodeURIComponent(url.slice(idx + marker.length));
}

async function uploadLessonThumb(lessonId, file) {
  if (!file || !/^image\//.test(file.type)) return { url: null, reason: 'invalid_type' };
  let blob;
  try { blob = await shrinkToWebp(file); } catch (e) { return { url: null, reason: 'invalid_type' }; }
  if (!blob) return { url: null, reason: 'invalid_type' };
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${makeId(lessonId)}.${ext}`;
  const { error } = await supabase.storage.from('lesson-thumbs').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
  if (error) return { url: null, reason: 'upload_failed', message: error.message };
  const { data } = supabase.storage.from('lesson-thumbs').getPublicUrl(path);
  return { url: data?.publicUrl || null, reason: data?.publicUrl ? null : 'upload_failed' };
}

const lessonsApi = {
  // Uploads a new thumbnail, saves it on the lesson, then removes the old
  // file so replacing never leaves orphans. Returns the updated lesson or null.
  async setThumb(id, file) {
    const before = await supabase.from('vault_lessons').select('thumb_url').eq('id', id).maybeSingle();
    const up = await uploadLessonThumb(id, file);
    if (!up.url) return null;
    const updated = await this.update(id, { thumbUrl: up.url });
    const oldPath = thumbPath(before.data && before.data.thumb_url);
    if (updated && oldPath) await supabase.storage.from('lesson-thumbs').remove([oldPath]);
    return updated;
  },
  async clearThumb(id) {
    const before = await supabase.from('vault_lessons').select('thumb_url').eq('id', id).maybeSingle();
    const updated = await this.update(id, { thumbUrl: '' });
    const oldPath = thumbPath(before.data && before.data.thumb_url);
    if (updated && oldPath) await supabase.storage.from('lesson-thumbs').remove([oldPath]);
    return updated;
  },
  async getAll() {
    const { data, error } = await supabase.from('vault_lessons').select('*').order('order', { ascending: true });
    if (error || !data) return [];
    return data.map(toLesson);
  },
  async getActive() {
    return (await this.getAll()).filter((l) => l.isActive);
  },
  // "טופ 8 של כולם": lesson ids only, most watched first, one fixed list per
  // fortnight (see supabase-vault-top.sql); empty when unavailable.
  async getTop() {
    const { data, error } = await supabase.rpc('hk_vault_top');
    return error || !data ? [] : data;
  },
  async getById(id) {
    const { data, error } = await supabase.from('vault_lessons').select('*').eq('id', id).maybeSingle();
    if (error || !data) return null;
    return toLesson(data);
  },
  async create(data) {
    const all = await this.getAll();
    const order = all.length ? Math.max(...all.map((l) => l.order)) + 1 : 0;
    const { data: row, error } = await supabase
      .from('vault_lessons')
      .insert({
        id: makeId('vlesson'),
        title: data.title,
        description: data.description || '',
        embed_url: data.embedUrl || '',
        hint_text: data.hintText || '',
        description_mode: data.descriptionMode || 'inline',
        order,
        is_active: data.isActive !== false,
      })
      .select()
      .single();
    if (error || !row) return null;
    return toLesson(row);
  },
  async update(id, changes) {
    const payload = {};
    if (changes.title !== undefined) payload.title = changes.title;
    if (changes.description !== undefined) payload.description = changes.description;
    if (changes.embedUrl !== undefined) payload.embed_url = changes.embedUrl;
    if (changes.hintText !== undefined) payload.hint_text = changes.hintText;
    if (changes.descriptionMode !== undefined) payload.description_mode = changes.descriptionMode;
    if (changes.isActive !== undefined) payload.is_active = changes.isActive;
    if (changes.unlockStreak !== undefined) payload.unlock_streak = changes.unlockStreak;
    if (changes.order !== undefined) payload.order = changes.order;
    if (changes.thumbUrl !== undefined) payload.thumb_url = changes.thumbUrl;
    const { data, error } = await supabase.from('vault_lessons').update(payload).eq('id', id).select().single();
    if (error || !data) return null;
    return toLesson(data);
  },
  async remove(id) {
    // comments.lesson_id has ON DELETE CASCADE, so this also removes the
    // lesson's comments at the DB level.
    const { error } = await supabase.from('vault_lessons').delete().eq('id', id);
    return !error;
  },
  async moveUp(id) {
    await reorder('vault_lessons', id, 'up');
  },
  async moveDown(id) {
    await reorder('vault_lessons', id, 'down');
  },
};

const highlightsApi = {
  async getAll() {
    const { data, error } = await supabase.from('vault_highlights').select('*').order('order', { ascending: true });
    if (error || !data) return [];
    const highlights = data.map(toHighlight);
    await Promise.all(
      highlights.map(async (h) => {
        if (h.mediaUrl) h.mediaUrl = await resolveTrailMediaUrl(h.mediaUrl);
      })
    );
    return highlights;
  },
  async getActive() {
    return (await this.getAll()).filter((h) => h.isActive);
  },
  // Returns { ok: true, highlight } on success, or { ok: false, reason }
  // where reason is 'invalid_type' | 'too_large' | 'upload_failed' |
  // 'db_save_failed' -- callers (see insightsTicker.js's wireTrailManager)
  // use this to show the master a specific reason instead of just
  // silently doing nothing.
  async create(data) {
    const all = await this.getAll();
    const order = all.length ? Math.max(...all.map((h) => h.order)) + 1 : 0;
    let mediaUrl = data.mediaUrl || '';
    if (data.file) {
      const uploaded = await uploadTrailMedia(data.file);
      if (!uploaded.url) return { ok: false, reason: uploaded.reason || 'upload_failed' };
      mediaUrl = uploaded.url;
    }
    const { data: row, error } = await supabase
      .from('vault_highlights')
      .insert({
        id: makeId('vhl'),
        text: data.text,
        order,
        is_active: data.isActive !== false,
        linked_lesson_ids: data.linkedLessonIds || [],
        depth_level: data.depthLevel || 'basic',
        show_in_ticker: data.showInTicker !== false,
        media_url: mediaUrl || '',
        description: data.description || '',
      })
      .select()
      .single();
    if (error || !row) {
      // Upload succeeded but the DB row didn't -- remove the now-orphaned
      // storage object instead of leaving a file with no highlight to
      // reference it.
      if (data.file && mediaUrl) {
        const path = trailMediaPath(mediaUrl);
        if (path) await supabase.storage.from('trail-media').remove([path]);
      }
      return { ok: false, reason: 'db_save_failed' };
    }
    return { ok: true, highlight: toHighlight(row) };
  },
  async update(id, changes) {
    const payload = {};
    if (changes.text !== undefined) payload.text = changes.text;
    if (changes.isActive !== undefined) payload.is_active = changes.isActive;
    if (changes.order !== undefined) payload.order = changes.order;
    if (changes.linkedLessonIds !== undefined) payload.linked_lesson_ids = changes.linkedLessonIds;
    if (changes.depthLevel !== undefined) payload.depth_level = changes.depthLevel;
    if (changes.showInTicker !== undefined) payload.show_in_ticker = changes.showInTicker;
    if (changes.description !== undefined) payload.description = changes.description;
    if (changes.file) {
      const uploaded = await uploadTrailMedia(changes.file);
      if (!uploaded.url) return { ok: false, reason: uploaded.reason || 'upload_failed' };
      await removeTrailMediaFor(id);
      payload.media_url = uploaded.url;
    } else if (changes.mediaUrl !== undefined) {
      if (changes.mediaUrl === '') await removeTrailMediaFor(id);
      payload.media_url = changes.mediaUrl;
    }
    const { data, error } = await supabase.from('vault_highlights').update(payload).eq('id', id).select().single();
    if (error || !data) {
      if (changes.file && payload.media_url) {
        const path = trailMediaPath(payload.media_url);
        if (path) await supabase.storage.from('trail-media').remove([path]);
      }
      return { ok: false, reason: 'db_save_failed' };
    }
    return { ok: true, highlight: toHighlight(data) };
  },
  async remove(id) {
    await removeTrailMediaFor(id);
    const { error } = await supabase.from('vault_highlights').delete().eq('id', id);
    return !error;
  },
  async moveUp(id) {
    await reorder('vault_highlights', id, 'up');
  },
  async moveDown(id) {
    await reorder('vault_highlights', id, 'down');
  },
};

const topicsApi = {
  async getAll() {
    const { data, error } = await supabase.from('vault_topics').select('*').order('order', { ascending: true });
    if (error || !data) return [];
    return data.map(toTopic);
  },
  async create({ name, linkedLessonIds }) {
    const all = await this.getAll();
    const order = all.length ? Math.max(...all.map((t) => t.order)) + 1 : 0;
    const { data: row, error } = await supabase
      .from('vault_topics')
      .insert({ id: makeId('vtopic'), name, order, linked_lesson_ids: linkedLessonIds || [] })
      .select()
      .single();
    if (error || !row) return null;
    return toTopic(row);
  },
  async update(id, changes) {
    const payload = {};
    if (changes.name !== undefined) payload.name = changes.name;
    if (changes.linkedLessonIds !== undefined) payload.linked_lesson_ids = changes.linkedLessonIds;
    const { data, error } = await supabase.from('vault_topics').update(payload).eq('id', id).select().single();
    if (error || !data) return null;
    return toTopic(data);
  },
  async remove(id) {
    const { error } = await supabase.from('vault_topics').delete().eq('id', id);
    return !error;
  },
};

// Internal lesson groups/headers (חלוקה פנימית של שיעורים לכותרות) --
// same exact shape as topics (a group just carries the lesson ids under
// it, see toTopic above), so toTopic/lessonLinkRow reuse is legitimate,
// not a coincidence: it's the same "name + linked_lesson_ids" pattern,
// just a different table/purpose (fixed display grouping vs a togglable
// filter). A lesson with no group falls into the default/ungrouped
// bucket purely in the UI -- no DB flag needed for that.
const groupsApi = {
  async getAll() {
    const { data, error } = await supabase.from('vault_lesson_groups').select('*').order('order', { ascending: true });
    if (error || !data) return [];
    return data.map(toTopic);
  },
  async create({ name, linkedLessonIds }) {
    const all = await this.getAll();
    const order = all.length ? Math.max(...all.map((g) => g.order)) + 1 : 0;
    const { data: row, error } = await supabase
      .from('vault_lesson_groups')
      .insert({ id: makeId('vgroup'), name, order, linked_lesson_ids: linkedLessonIds || [] })
      .select()
      .single();
    if (error || !row) return null;
    return toTopic(row);
  },
  async update(id, changes) {
    const payload = {};
    if (changes.name !== undefined) payload.name = changes.name;
    if (changes.linkedLessonIds !== undefined) payload.linked_lesson_ids = changes.linkedLessonIds;
    if (changes.featuredLessonId !== undefined) payload.featured_lesson_id = changes.featuredLessonId;
    const { data, error } = await supabase.from('vault_lesson_groups').update(payload).eq('id', id).select().single();
    if (error || !data) return null;
    return toTopic(data);
  },
  async remove(id) {
    const { error } = await supabase.from('vault_lesson_groups').delete().eq('id', id);
    return !error;
  },
};

export const vaultStore = {
  lessons: lessonsApi,
  highlights: highlightsApi,
  topics: topicsApi,
  groups: groupsApi,
};
