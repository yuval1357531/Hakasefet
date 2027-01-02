// Diamond ratings for the vault lessons ('lesson_ratings': one row per user
// per lesson). A student reads only their own row; the master reads them all.

import { supabase } from '../supabaseClient.js';

export const ratingsStore = {
  async getForLesson(lessonId) {
    const { data, error } = await supabase.from('lesson_ratings').select('user_id, rating').eq('lesson_id', lessonId);
    if (error || !data) return [];
    return data.map((r) => ({ userId: r.user_id, rating: r.rating }));
  },

  // The lesson's average (1-5), or null before the first rating.
  async getAverage(lessonId) {
    const { data, error } = await supabase.rpc('hk_lesson_rating', { p_lesson: lessonId });
    return error || data === null || data === undefined ? null : Number(data);
  },

  async set(userId, lessonId, rating) {
    const { error } = await supabase
      .from('lesson_ratings')
      .upsert({ user_id: userId, lesson_id: lessonId, rating, updated_at: new Date().toISOString() }, { onConflict: 'user_id,lesson_id' });
    return !error;
  },
};
