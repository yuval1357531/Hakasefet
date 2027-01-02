-- הכספת — צילום מלא של מבנה מסד הנתונים (Supabase project zlxuyvvriwwvvlkbrzgb)
-- נוצר אוטומטית מהמסד החי ב-2027-01-02. בלי נתונים — רק מבנה:
-- טבלאות, מפתחות זרים, אינדקסים, פונקציות, הרשאות, טריגרים, מדיניות RLS ו-buckets.
-- לבנייה מחדש על פרויקט Supabase ריק: להריץ את כל הקובץ פעם אחת ב-SQL Editor.
-- אחר כך טוענים את הנתונים עם tools/backup/restore.mjs (ראו SYSTEM-REBUILD.md, סעיף 5).

set check_function_bodies = off;

create table if not exists public.bot_knowledge_items (
  id text not null,
  type text not null,
  title text not null default ''::text,
  content text not null default ''::text,
  file_url text,
  created_at timestamp with time zone not null default now(),
  constraint bot_knowledge_items_pkey PRIMARY KEY (id),
  constraint bot_knowledge_items_type_check CHECK ((type = ANY (ARRAY['text'::text, 'file'::text, 'transcript'::text])))
);
alter table public.bot_knowledge_items enable row level security;

create table if not exists public.burn_paths (
  user_id uuid not null,
  started_at timestamp with time zone not null default now(),
  log jsonb not null default '{}'::jsonb,
  completed_at timestamp with time zone,
  constraint burn_paths_pkey PRIMARY KEY (user_id)
);
alter table public.burn_paths enable row level security;

create table if not exists public.comments (
  id uuid not null default gen_random_uuid(),
  lesson_id text not null,
  user_id uuid not null,
  display_name text not null,
  text text not null,
  status text not null default 'pending'::text,
  created_at timestamp with time zone not null default now(),
  reply_to uuid,
  constraint comments_pkey PRIMARY KEY (id),
  constraint comments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'hidden'::text]))),
  constraint comments_text_check CHECK (((char_length(text) >= 1) AND (char_length(text) <= 2000)))
);
alter table public.comments enable row level security;

create table if not exists public.content_lessons (
  id text not null,
  module_id text not null,
  title text not null,
  description text not null default ''::text,
  video_url text not null default ''::text,
  text_content text not null default ''::text,
  attachments jsonb not null default '[]'::jsonb,
  duration text not null default ''::text,
  order integer not null default 0,
  is_active boolean not null default true,
  constraint content_lessons_pkey PRIMARY KEY (id)
);
alter table public.content_lessons enable row level security;

create table if not exists public.courses (
  id text not null,
  section_id text not null,
  title text not null,
  description text not null default ''::text,
  thumbnail text,
  is_active boolean not null default true,
  order integer not null default 0,
  constraint courses_pkey PRIMARY KEY (id)
);
alter table public.courses enable row level security;

create table if not exists public.daily_wheel_sentences (
  id text not null,
  text text not null,
  created_at timestamp with time zone not null default now(),
  topic text,
  constraint daily_wheel_sentences_pkey PRIMARY KEY (id)
);
alter table public.daily_wheel_sentences enable row level security;

create table if not exists public.daily_wheel_spins (
  user_id uuid not null,
  sentence_id text,
  sentence_text text not null,
  spun_at timestamp with time zone not null default now(),
  seen_ids text[] not null default '{}'::text[],
  constraint daily_wheel_spins_pkey PRIMARY KEY (user_id)
);
alter table public.daily_wheel_spins enable row level security;

create table if not exists public.device_alerts (
  id uuid not null default gen_random_uuid(),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  last_seen_at timestamp with time zone not null default now(),
  occurrence_count integer not null default 1,
  resolved boolean not null default false,
  resolved_at timestamp with time zone,
  student_id uuid not null,
  reason text not null,
  constraint device_alerts_pkey PRIMARY KEY (id)
);
alter table public.device_alerts enable row level security;

create table if not exists public.failed_master_login_attempts (
  id uuid not null default gen_random_uuid(),
  created_at timestamp with time zone not null default now(),
  ip text,
  user_agent text,
  device_type text,
  os text,
  browser text,
  fingerprint text,
  target_is_master boolean not null default true,
  constraint failed_master_login_attempts_pkey PRIMARY KEY (id)
);
alter table public.failed_master_login_attempts enable row level security;

create table if not exists public.free_tutorials (
  id text not null,
  lesson_id text not null,
  slug text not null,
  public_title text,
  active boolean not null default true,
  expires_at date,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint free_tutorials_pkey PRIMARY KEY (id),
  constraint free_tutorials_slug_key UNIQUE (slug)
);
alter table public.free_tutorials enable row level security;

create table if not exists public.freedom_comments (
  id uuid not null default gen_random_uuid(),
  lesson_id text not null,
  user_id uuid not null,
  display_name text not null,
  text text not null,
  status text not null default 'pending'::text,
  created_at timestamp with time zone not null default now(),
  constraint freedom_comments_pkey PRIMARY KEY (id),
  constraint freedom_comments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'hidden'::text])))
);
alter table public.freedom_comments enable row level security;

create table if not exists public.freedom_highlights (
  id text not null,
  text text not null,
  order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default now(),
  linked_lesson_ids text[] not null default '{}'::text[],
  depth_level text not null default 'basic'::text,
  show_in_ticker boolean not null default true,
  media_url text not null default ''::text,
  description text,
  constraint freedom_highlights_depth_level_check CHECK ((depth_level = ANY (ARRAY['basic'::text, 'medium'::text, 'deep'::text]))),
  constraint freedom_highlights_pkey PRIMARY KEY (id)
);
alter table public.freedom_highlights enable row level security;

create table if not exists public.freedom_lessons (
  id text not null,
  title text not null,
  description text not null default ''::text,
  embed_url text not null default ''::text,
  order integer not null default 0,
  is_active boolean not null default true,
  hint_text text not null default ''::text,
  description_mode text not null default 'inline'::text,
  unlock_streak integer,
  constraint freedom_lessons_description_mode_check CHECK ((description_mode = ANY (ARRAY['inline'::text, 'popup'::text]))),
  constraint freedom_lessons_pkey PRIMARY KEY (id),
  constraint freedom_lessons_unlock_streak_check CHECK (((unlock_streak IS NULL) OR (unlock_streak > 0)))
);
alter table public.freedom_lessons enable row level security;

create table if not exists public.freedom_messages (
  id text not null,
  linked_lesson_id text not null,
  text text not null,
  order integer not null default 0,
  constraint freedom_messages_pkey PRIMARY KEY (id)
);
alter table public.freedom_messages enable row level security;

create table if not exists public.journal_saved_items (
  id uuid not null default gen_random_uuid(),
  student_id uuid not null,
  section_id text not null,
  highlight_id text not null,
  lesson_id text not null,
  saved_at timestamp with time zone not null default now(),
  constraint journal_saved_items_pkey PRIMARY KEY (id),
  constraint journal_saved_items_section_id_check CHECK ((section_id = ANY (ARRAY['vault'::text, 'survivalToFreedom'::text, 'personalGuidance'::text]))),
  constraint journal_saved_items_student_id_highlight_id_lesson_id_key UNIQUE (student_id, highlight_id, lesson_id)
);
alter table public.journal_saved_items enable row level security;

create table if not exists public.lesson_melts (
  user_id uuid not null,
  section text not null,
  lesson_id text not null,
  melted_at timestamp with time zone not null default now(),
  constraint lesson_melts_pkey PRIMARY KEY (user_id, section, lesson_id)
);
alter table public.lesson_melts enable row level security;

create table if not exists public.lesson_ratings (
  user_id uuid not null,
  lesson_id text not null,
  rating smallint not null,
  updated_at timestamp with time zone not null default now(),
  constraint lesson_ratings_pkey PRIMARY KEY (user_id, lesson_id),
  constraint lesson_ratings_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);
alter table public.lesson_ratings enable row level security;

create table if not exists public.login_events (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamp with time zone not null default now(),
  device_type text,
  os text,
  browser text,
  device_fingerprint text,
  ip text,
  user_agent text,
  constraint login_events_pkey PRIMARY KEY (id)
);
alter table public.login_events enable row level security;

create table if not exists public.login_streaks (
  user_id uuid not null,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  last_day date,
  updated_at timestamp with time zone not null default now(),
  last_pull_at timestamp with time zone,
  deadline_at timestamp with time zone,
  constraint login_streaks_pkey PRIMARY KEY (user_id)
);
alter table public.login_streaks enable row level security;

create table if not exists public.login_streaks_backup_20261125 (
  user_id uuid,
  current_streak integer,
  best_streak integer,
  last_day date,
  updated_at timestamp with time zone
);
alter table public.login_streaks_backup_20261125 enable row level security;

create table if not exists public.master_login_alerts (
  id uuid not null default gen_random_uuid(),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  source_key text not null,
  attempt_count integer not null default 1,
  last_attempt_at timestamp with time zone not null default now(),
  ip text,
  user_agent text,
  device_type text,
  os text,
  browser text,
  fingerprint text,
  matched_student_id uuid,
  match_confidence text,
  resolved boolean not null default false,
  resolved_at timestamp with time zone,
  constraint master_login_alerts_pkey PRIMARY KEY (id)
);
alter table public.master_login_alerts enable row level security;

create table if not exists public.modules (
  id text not null,
  course_id text not null,
  title text not null,
  description text not null default ''::text,
  order integer not null default 0,
  constraint modules_pkey PRIMARY KEY (id)
);
alter table public.modules enable row level security;

create table if not exists public.password_reset_events (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  email text not null,
  created_at timestamp with time zone not null default now(),
  constraint password_reset_events_pkey PRIMARY KEY (id)
);
alter table public.password_reset_events enable row level security;

create table if not exists public.personal_guidance_comments (
  id uuid not null default gen_random_uuid(),
  lesson_id text not null,
  user_id uuid not null,
  display_name text not null,
  text text not null,
  status text not null default 'pending'::text,
  created_at timestamp with time zone not null default now(),
  constraint personal_guidance_comments_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_comments enable row level security;

create table if not exists public.personal_guidance_highlights (
  id text not null,
  text text not null,
  order integer not null default 0,
  is_active boolean not null default true,
  linked_lesson_ids text[] not null default '{}'::text[],
  depth_level text not null default 'basic'::text,
  show_in_ticker boolean not null default true,
  media_url text not null default ''::text,
  description text,
  constraint personal_guidance_highlights_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_highlights enable row level security;

create table if not exists public.personal_guidance_lesson_groups (
  id text not null,
  name text not null,
  order integer not null default 0,
  linked_lesson_ids text[] not null default '{}'::text[],
  constraint personal_guidance_lesson_groups_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_lesson_groups enable row level security;

create table if not exists public.personal_guidance_lessons (
  id text not null,
  title text not null,
  description text not null default ''::text,
  embed_url text not null default ''::text,
  hint_text text not null default ''::text,
  description_mode text not null default 'inline'::text,
  order integer not null default 0,
  is_active boolean not null default true,
  constraint personal_guidance_lessons_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_lessons enable row level security;

create table if not exists public.personal_guidance_locked_faqs (
  id text not null,
  question text not null,
  answer text not null default ''::text,
  order integer not null default 0,
  created_at timestamp with time zone not null default now(),
  constraint personal_guidance_locked_faqs_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_locked_faqs enable row level security;

create table if not exists public.personal_guidance_topics (
  id text not null,
  name text not null,
  order integer not null default 0,
  linked_lesson_ids text[] not null default '{}'::text[],
  constraint personal_guidance_topics_pkey PRIMARY KEY (id)
);
alter table public.personal_guidance_topics enable row level security;

create table if not exists public.personal_notebook_entries (
  id text not null,
  student_id uuid not null,
  text text not null,
  created_at timestamp with time zone not null default now(),
  constraint personal_notebook_entries_pkey PRIMARY KEY (id)
);
alter table public.personal_notebook_entries enable row level security;

create table if not exists public.profiles (
  id uuid not null,
  full_name text not null,
  is_admin boolean not null default false,
  status text not null default 'active'::text,
  permission_survival_to_freedom boolean not null default false,
  permission_vault boolean not null default false,
  permission_jaurius_bot boolean not null default false,
  created_at timestamp with time zone not null default now(),
  last_login timestamp with time zone,
  email text not null,
  access_expiry_date date,
  permission_personal_guidance boolean not null default false,
  active_session_id text,
  journal_seen_by_admin_at timestamp with time zone,
  constraint profiles_pkey PRIMARY KEY (id),
  constraint profiles_status_check CHECK ((status = ANY (ARRAY['active'::text, 'blocked'::text])))
);
alter table public.profiles enable row level security;

create table if not exists public.progress (
  user_id uuid not null,
  lesson_id text not null,
  is_completed boolean not null default false,
  last_watched_at timestamp with time zone,
  progress_percent integer not null default 0,
  constraint progress_pkey PRIMARY KEY (user_id, lesson_id),
  constraint progress_progress_percent_check CHECK ((progress_percent = ANY (ARRAY[0, 100])))
);
alter table public.progress enable row level security;

create table if not exists public.sections (
  id text not null,
  title text not null,
  description text not null default ''::text,
  is_active boolean not null default true,
  required_permission text not null,
  clarification_note text,
  locked_title text,
  locked_description text,
  locked_cta text,
  locked_media_url text,
  constraint sections_pkey PRIMARY KEY (id)
);
alter table public.sections enable row level security;

create table if not exists public.streak_claims (
  user_id uuid not null,
  reward_id text not null,
  claimed_at timestamp with time zone not null default now(),
  constraint streak_claims_pkey PRIMARY KEY (user_id, reward_id)
);
alter table public.streak_claims enable row level security;

create table if not exists public.streak_rewards (
  id text not null,
  days integer not null,
  title text not null,
  description text,
  icon text,
  created_at timestamp with time zone not null default now(),
  constraint streak_rewards_days_check CHECK ((days > 0)),
  constraint streak_rewards_pkey PRIMARY KEY (id)
);
alter table public.streak_rewards enable row level security;

create table if not exists public.student_focus_items (
  id text not null,
  student_id uuid not null,
  type text not null,
  text text not null,
  status text not null default 'open'::text,
  created_by uuid,
  created_at timestamp with time zone not null default now(),
  done_at timestamp with time zone,
  title text,
  is_important boolean not null default false,
  broadcast_id text,
  attachment_path text,
  attachment_name text,
  constraint student_focus_items_pkey PRIMARY KEY (id),
  constraint student_focus_items_status_check CHECK ((status = ANY (ARRAY['open'::text, 'done'::text]))),
  constraint student_focus_items_type_check CHECK ((type = ANY (ARRAY['pinned'::text, 'task'::text])))
);
alter table public.student_focus_items enable row level security;

create table if not exists public.vault_highlights (
  id text not null,
  text text not null,
  order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default now(),
  linked_lesson_ids text[] not null default '{}'::text[],
  depth_level text not null default 'basic'::text,
  show_in_ticker boolean not null default true,
  media_url text not null default ''::text,
  description text,
  constraint vault_highlights_depth_level_check CHECK ((depth_level = ANY (ARRAY['basic'::text, 'medium'::text, 'deep'::text]))),
  constraint vault_highlights_pkey PRIMARY KEY (id)
);
alter table public.vault_highlights enable row level security;

create table if not exists public.vault_lesson_groups (
  id text not null,
  name text not null,
  order integer not null default 0,
  linked_lesson_ids text[] not null default '{}'::text[],
  featured_lesson_id text,
  constraint vault_lesson_groups_pkey PRIMARY KEY (id)
);
alter table public.vault_lesson_groups enable row level security;

create table if not exists public.vault_lessons (
  id text not null,
  title text not null,
  description text not null default ''::text,
  embed_url text not null default ''::text,
  order integer not null default 0,
  is_active boolean not null default true,
  hint_text text not null default ''::text,
  description_mode text not null default 'inline'::text,
  unlock_streak integer,
  thumb_url text,
  constraint vault_lessons_description_mode_check CHECK ((description_mode = ANY (ARRAY['inline'::text, 'popup'::text]))),
  constraint vault_lessons_pkey PRIMARY KEY (id),
  constraint vault_lessons_unlock_streak_check CHECK (((unlock_streak IS NULL) OR (unlock_streak > 0)))
);
alter table public.vault_lessons enable row level security;

create table if not exists public.vault_lessons_order_backup_20261231 (
  id text,
  order integer
);
alter table public.vault_lessons_order_backup_20261231 enable row level security;

create table if not exists public.vault_top_periods (
  period_start date not null,
  lesson_ids text[] not null,
  source text not null default 'portal'::text,
  constraint vault_top_periods_pkey PRIMARY KEY (period_start)
);
alter table public.vault_top_periods enable row level security;

create table if not exists public.vault_topics (
  id text not null,
  name text not null,
  order integer not null default 0,
  created_at timestamp with time zone not null default now(),
  linked_lesson_ids text[] not null default '{}'::text[],
  constraint vault_topics_pkey PRIMARY KEY (id)
);
alter table public.vault_topics enable row level security;

alter table public.burn_paths add constraint burn_paths_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.comments add constraint comments_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES vault_lessons(id) ON DELETE CASCADE;

alter table public.comments add constraint comments_reply_to_fkey FOREIGN KEY (reply_to) REFERENCES comments(id) ON DELETE SET NULL;

alter table public.comments add constraint comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.content_lessons add constraint content_lessons_module_id_fkey FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE CASCADE;

alter table public.courses add constraint courses_section_id_fkey FOREIGN KEY (section_id) REFERENCES sections(id);

alter table public.daily_wheel_spins add constraint daily_wheel_spins_sentence_id_fkey FOREIGN KEY (sentence_id) REFERENCES daily_wheel_sentences(id) ON DELETE SET NULL;

alter table public.daily_wheel_spins add constraint daily_wheel_spins_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.device_alerts add constraint device_alerts_student_id_fkey FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.free_tutorials add constraint free_tutorials_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES vault_lessons(id) ON DELETE CASCADE;

alter table public.freedom_comments add constraint freedom_comments_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES freedom_lessons(id) ON DELETE CASCADE;

alter table public.freedom_comments add constraint freedom_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.freedom_messages add constraint freedom_messages_linked_lesson_id_fkey FOREIGN KEY (linked_lesson_id) REFERENCES freedom_lessons(id) ON DELETE CASCADE;

alter table public.journal_saved_items add constraint journal_saved_items_student_id_fkey FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.lesson_melts add constraint lesson_melts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.lesson_ratings add constraint lesson_ratings_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES vault_lessons(id) ON DELETE CASCADE;

alter table public.lesson_ratings add constraint lesson_ratings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.login_events add constraint login_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.login_streaks add constraint login_streaks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.master_login_alerts add constraint master_login_alerts_matched_student_id_fkey FOREIGN KEY (matched_student_id) REFERENCES profiles(id) ON DELETE SET NULL;

alter table public.modules add constraint modules_course_id_fkey FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE;

alter table public.password_reset_events add constraint password_reset_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.personal_notebook_entries add constraint personal_notebook_entries_student_id_fkey FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.progress add constraint progress_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.streak_claims add constraint streak_claims_reward_id_fkey FOREIGN KEY (reward_id) REFERENCES streak_rewards(id) ON DELETE CASCADE;

alter table public.streak_claims add constraint streak_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.student_focus_items add constraint student_focus_items_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);

alter table public.student_focus_items add constraint student_focus_items_student_id_fkey FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

CREATE INDEX comments_reply_to_idx ON public.comments USING btree (reply_to);

CREATE UNIQUE INDEX device_alerts_active_student_idx ON public.device_alerts USING btree (student_id) WHERE (NOT resolved);

CREATE INDEX failed_master_login_attempts_fp_idx ON public.failed_master_login_attempts USING btree (fingerprint, created_at);

CREATE INDEX failed_master_login_attempts_ip_idx ON public.failed_master_login_attempts USING btree (ip, created_at);

CREATE INDEX idx_comments_lesson_id ON public.comments USING btree (lesson_id);

CREATE INDEX idx_comments_user_id ON public.comments USING btree (user_id);

CREATE INDEX idx_content_lessons_module_id ON public.content_lessons USING btree (module_id);

CREATE INDEX idx_courses_section_id ON public.courses USING btree (section_id);

CREATE INDEX idx_freedom_comments_lesson_id ON public.freedom_comments USING btree (lesson_id);

CREATE INDEX idx_freedom_comments_user_id ON public.freedom_comments USING btree (user_id);

CREATE INDEX idx_freedom_messages_linked_lesson_id ON public.freedom_messages USING btree (linked_lesson_id);

CREATE INDEX idx_modules_course_id ON public.modules USING btree (course_id);

CREATE INDEX idx_password_reset_events_created_at ON public.password_reset_events USING btree (created_at DESC);

CREATE INDEX idx_password_reset_events_user_id ON public.password_reset_events USING btree (user_id);

CREATE INDEX idx_student_focus_items_created_by ON public.student_focus_items USING btree (created_by);

CREATE INDEX idx_student_focus_items_student_id ON public.student_focus_items USING btree (student_id);

CREATE INDEX lesson_ratings_lesson_idx ON public.lesson_ratings USING btree (lesson_id);

CREATE INDEX login_events_user_id_idx ON public.login_events USING btree (user_id, created_at DESC);

CREATE UNIQUE INDEX master_login_alerts_active_source_key_idx ON public.master_login_alerts USING btree (source_key) WHERE (NOT resolved);

CREATE OR REPLACE FUNCTION public.burn_master_set(p_done integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  steps text[] := hk_burn_steps();
  l jsonb := '{}'::jsonb;
  i int;
begin
  if uid is null or not hk_is_admin() then raise exception 'master only'; end if;
  if p_done < 0 then
    delete from public.burn_paths where user_id = uid;
    return;
  end if;
  for i in 1..least(p_done, 7) loop
    l := l || jsonb_build_object(steps[i], (today - (least(p_done, 7) - i + 1))::text);
  end loop;
  -- started_at = now: only lessons he opens from here on count, so the light
  -- stays exactly where he put it
  insert into public.burn_paths (user_id, started_at, log, completed_at)
  values (uid, now(), l, case when p_done >= 7 then now() end)
  on conflict (user_id) do update set started_at = now(), log = excluded.log, completed_at = excluded.completed_at;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.burn_sync(p_start boolean DEFAULT false)
 RETURNS TABLE(out_started timestamp with time zone, out_log jsonb, out_completed timestamp with time zone, out_today date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  steps text[] := hk_burn_steps();
  r public.burn_paths%rowtype;
  i int;
  prev date;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_start then
    insert into public.burn_paths (user_id) values (uid) on conflict (user_id) do nothing;
  end if;
  select * into r from public.burn_paths where user_id = uid for update;
  if not found then
    return query select null::timestamptz, '{}'::jsonb, null::timestamptz, today;
    return;
  end if;
  if r.completed_at is null then
    for i in 1..7 loop
      continue when r.log ? steps[i];
      if i > 1 then
        prev := (r.log ->> steps[i - 1])::date;
        exit when prev is null or prev >= today;
      end if;
      exit when not exists (
        select 1 from public.progress p
         where p.user_id = uid and p.lesson_id = steps[i]
           and p.is_completed and p.last_watched_at >= r.started_at
      );
      r.log := r.log || jsonb_build_object(steps[i], today::text);
      if i = 7 then r.completed_at := now(); end if;
      exit;
    end loop;
    update public.burn_paths set log = r.log, completed_at = r.completed_at where user_id = uid;
  end if;
  if r.log ? steps[6] then
    insert into public.lesson_melts (user_id, section, lesson_id)
    values (uid, 'survivalToFreedom', steps[7]) on conflict do nothing;
  end if;
  return query select r.started_at, r.log, r.completed_at, today;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_streak_state()
 RETURNS TABLE(out_current integer, out_best integer, out_last_day date, out_deadline timestamp with time zone, out_now timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when l.deadline_at is not null and now() <= l.deadline_at then l.current_streak else 0 end,
         coalesce(l.best_streak, 0), l.last_day, l.deadline_at, now()
    from (select auth.uid() as uid) me
    left join public.login_streaks l on l.user_id = me.uid
   where me.uid is not null;
$function$
;

CREATE OR REPLACE FUNCTION public.has_section_permission(p_section_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select
      case p_section_id
        when 'survivalToFreedom' then p.permission_survival_to_freedom
        when 'vault' then p.permission_vault
        when 'jauriusBot' then p.permission_jaurius_bot
        else false
      end
    from profiles p where p.id = auth.uid()
  ), false);
$function$
;

CREATE OR REPLACE FUNCTION public.hk_best_streak()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select best_streak from public.login_streaks where user_id = auth.uid()), 0);
$function$
;

CREATE OR REPLACE FUNCTION public.hk_burn_steps()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select array['vlesson-1', 'vlesson-2', 'flesson-mu5030plj1cou', 'vlesson-mv0rn5xz9cmrr',
               'flesson-mv0runti37o6a', 'vlesson-3', 'flesson-muny6f0zh91at'];
$function$
;

CREATE OR REPLACE FUNCTION public.hk_comment_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null then
    select coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), new.display_name)
      into new.display_name from profiles p where p.id = new.user_id;
    new.created_at := now();
  end if;
  if new.reply_to is not null and not exists (select 1 from comments c where c.id = new.reply_to and c.lesson_id = new.lesson_id) then
    new.reply_to := null;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.hk_count_lever_pull()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  r public.login_streaks%rowtype;
  n integer;
begin
  if auth.uid() is null or auth.uid() <> new.user_id or hk_is_admin() then
    return new;
  end if;
  insert into public.login_streaks (user_id) values (new.user_id) on conflict (user_id) do nothing;
  select * into r from public.login_streaks where user_id = new.user_id for update;
  if r.last_pull_at is null or now() >= hk_lever_unlock_at(r.last_pull_at) then
    if r.deadline_at is not null and now() <= r.deadline_at then
      n := case when r.last_day = today then r.current_streak else r.current_streak + 1 end;
    else
      n := 1;
    end if;
    update public.login_streaks
       set current_streak = n,
           best_streak = greatest(r.best_streak, n),
           last_day = today,
           last_pull_at = now(),
           deadline_at = hk_streak_deadline(now()),  -- 48 שעות, בלי שעות השבת
           updated_at = now()
     where user_id = new.user_id
    returning * into r;
  end if;
  new.spun_at := r.last_pull_at;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hk_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$function$
;

CREATE OR REPLACE FUNCTION public.hk_is_melted(p_section text, p_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.lesson_melts
     where user_id = auth.uid() and section = p_section and lesson_id = p_id
  );
$function$
;

CREATE OR REPLACE FUNCTION public.hk_lesson_rating(p_lesson text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select round(avg(r.rating), 2) from lesson_ratings r
   where r.lesson_id = p_lesson and (hk_is_admin() or has_section_permission('vault'));
$function$
;

CREATE OR REPLACE FUNCTION public.hk_lever_unlock_at(p timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select greatest(p + interval '20 hours',
                  (((p at time zone 'Asia/Jerusalem')::date + 1)::timestamp at time zone 'Asia/Jerusalem'));
$function$
;

CREATE OR REPLACE FUNCTION public.hk_locked_lessons()
 RETURNS TABLE(section text, id text, title text, ord integer, unlock_streak integer, days_left integer, ready boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select public.hk_best_streak() as best, public.hk_is_admin() as adm)
  select 'vault'::text, l.id::text, l.title::text, l."order"::integer, l.unlock_streak,
         greatest(0, l.unlock_streak - me.best), me.best >= l.unlock_streak
    from public.vault_lessons l, me
   where l.is_active and l.unlock_streak is not null and not me.adm
     and not public.hk_is_melted('vault', l.id::text)
  union all
  select 'survivalToFreedom'::text, l.id::text, l.title::text, l."order"::integer, l.unlock_streak,
         greatest(0, l.unlock_streak - me.best), me.best >= l.unlock_streak
    from public.freedom_lessons l, me
   where l.is_active and l.unlock_streak is not null and not me.adm
     and not public.hk_is_melted('survivalToFreedom', l.id::text);
$function$
;

CREATE OR REPLACE FUNCTION public.hk_melt_lesson(p_section text, p_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  need integer;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_section = 'vault' then
    select unlock_streak into need from public.vault_lessons where id::text = p_id and is_active;
  elsif p_section = 'survivalToFreedom' then
    select unlock_streak into need from public.freedom_lessons where id::text = p_id and is_active;
  else
    return false;
  end if;
  if need is null then
    return true;
  end if;
  if public.hk_best_streak() < need then
    return false;
  end if;
  insert into public.lesson_melts (user_id, section, lesson_id) values (uid, p_section, p_id)
    on conflict do nothing;
  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hk_streak_deadline(p timestamp with time zone, span interval DEFAULT '48:00:00'::interval)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  t timestamptz := p;
  remaining interval := span;
  loc timestamp;
  fri date;
  s timestamptz;
  e timestamptz;
begin
  loop
    loc := t at time zone 'Asia/Jerusalem';
    fri := loc::date + ((5 - extract(dow from loc)::int + 7) % 7);
    -- שבת שכבר התחילה (למשל שבת בבוקר) שייכת לשישי הקודם
    if ((fri - 6) + time '20:00') at time zone 'Asia/Jerusalem' > t then
      fri := fri - 7;
    end if;
    s := (fri + time '18:00') at time zone 'Asia/Jerusalem';
    e := ((fri + 1) + time '20:00') at time zone 'Asia/Jerusalem';
    if t >= s then
      t := e;              -- בתוך שבת: הזמן לא רץ
    elsif t + remaining <= s then
      return t + remaining;
    else
      remaining := remaining - (s - t);
      t := e;
    end if;
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hk_vault_top()
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  start_day date := date '2026-12-27' + ((today - date '2026-12-27') / 14) * 14;
  ids text[];
begin
  if auth.uid() is null or not (hk_is_admin() or has_section_permission('vault')) then
    return '{}';
  end if;
  select lesson_ids into ids from vault_top_periods where period_start = start_day;
  if ids is not null then return ids; end if;
  select array_agg(r.id order by r.recent desc, r.total desc, r.ord) into ids
    from (
      select l.id::text as id, l."order" as ord, count(*) as total,
             count(*) filter (where p.last_watched_at > now() - interval '14 days') as recent
        from progress p
        join vault_lessons l on l.id::text = p.lesson_id
       where l.is_active and l.title !~ '^\s*מבוא'
       group by l.id, l."order"
       order by recent desc, total desc, l."order"
       limit 14
    ) r;
  if ids is null then return '{}'; end if;
  insert into vault_top_periods (period_start, lesson_ids) values (start_day, ids)
    on conflict (period_start) do nothing;
  select lesson_ids into ids from vault_top_periods where period_start = start_day;
  return ids;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false);
$function$
;

CREATE OR REPLACE FUNCTION public.set_active_session_id(new_session_id text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update public.profiles
  set active_session_id = new_session_id
  where id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.touch_login_streak()
 RETURNS TABLE(out_current integer, out_best integer, out_last_day date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  return query select s.out_current, s.out_best, s.out_last_day from public.get_streak_state() s;
end;
$function$
;

revoke execute on function public.burn_master_set(p_done integer) from public, anon, authenticated;
grant execute on function public.burn_master_set(p_done integer) to authenticated;
grant execute on function public.burn_master_set(p_done integer) to service_role;

revoke execute on function public.burn_sync(p_start boolean) from public, anon, authenticated;
grant execute on function public.burn_sync(p_start boolean) to authenticated;
grant execute on function public.burn_sync(p_start boolean) to service_role;

revoke execute on function public.get_streak_state() from public, anon, authenticated;
grant execute on function public.get_streak_state() to authenticated;
grant execute on function public.get_streak_state() to service_role;

revoke execute on function public.has_section_permission(p_section_id text) from public, anon, authenticated;
grant execute on function public.has_section_permission(p_section_id text) to public;
grant execute on function public.has_section_permission(p_section_id text) to authenticated;
grant execute on function public.has_section_permission(p_section_id text) to service_role;

revoke execute on function public.hk_best_streak() from public, anon, authenticated;
grant execute on function public.hk_best_streak() to public;
grant execute on function public.hk_best_streak() to anon;
grant execute on function public.hk_best_streak() to authenticated;
grant execute on function public.hk_best_streak() to service_role;

revoke execute on function public.hk_burn_steps() from public, anon, authenticated;
grant execute on function public.hk_burn_steps() to public;
grant execute on function public.hk_burn_steps() to anon;
grant execute on function public.hk_burn_steps() to authenticated;
grant execute on function public.hk_burn_steps() to service_role;

revoke execute on function public.hk_comment_identity() from public, anon, authenticated;
grant execute on function public.hk_comment_identity() to service_role;

revoke execute on function public.hk_count_lever_pull() from public, anon, authenticated;
grant execute on function public.hk_count_lever_pull() to service_role;

revoke execute on function public.hk_is_admin() from public, anon, authenticated;
grant execute on function public.hk_is_admin() to public;
grant execute on function public.hk_is_admin() to anon;
grant execute on function public.hk_is_admin() to authenticated;
grant execute on function public.hk_is_admin() to service_role;

revoke execute on function public.hk_is_melted(p_section text, p_id text) from public, anon, authenticated;
grant execute on function public.hk_is_melted(p_section text, p_id text) to public;
grant execute on function public.hk_is_melted(p_section text, p_id text) to anon;
grant execute on function public.hk_is_melted(p_section text, p_id text) to authenticated;
grant execute on function public.hk_is_melted(p_section text, p_id text) to service_role;

revoke execute on function public.hk_lesson_rating(p_lesson text) from public, anon, authenticated;
grant execute on function public.hk_lesson_rating(p_lesson text) to authenticated;
grant execute on function public.hk_lesson_rating(p_lesson text) to service_role;

revoke execute on function public.hk_lever_unlock_at(p timestamp with time zone) from public, anon, authenticated;
grant execute on function public.hk_lever_unlock_at(p timestamp with time zone) to public;
grant execute on function public.hk_lever_unlock_at(p timestamp with time zone) to anon;
grant execute on function public.hk_lever_unlock_at(p timestamp with time zone) to authenticated;
grant execute on function public.hk_lever_unlock_at(p timestamp with time zone) to service_role;

revoke execute on function public.hk_locked_lessons() from public, anon, authenticated;
grant execute on function public.hk_locked_lessons() to public;
grant execute on function public.hk_locked_lessons() to anon;
grant execute on function public.hk_locked_lessons() to authenticated;
grant execute on function public.hk_locked_lessons() to service_role;

revoke execute on function public.hk_melt_lesson(p_section text, p_id text) from public, anon, authenticated;
grant execute on function public.hk_melt_lesson(p_section text, p_id text) to public;
grant execute on function public.hk_melt_lesson(p_section text, p_id text) to anon;
grant execute on function public.hk_melt_lesson(p_section text, p_id text) to authenticated;
grant execute on function public.hk_melt_lesson(p_section text, p_id text) to service_role;

revoke execute on function public.hk_streak_deadline(p timestamp with time zone, span interval) from public, anon, authenticated;
grant execute on function public.hk_streak_deadline(p timestamp with time zone, span interval) to service_role;

revoke execute on function public.hk_vault_top() from public, anon, authenticated;
grant execute on function public.hk_vault_top() to authenticated;
grant execute on function public.hk_vault_top() to service_role;

revoke execute on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to service_role;

revoke execute on function public.set_active_session_id(new_session_id text) from public, anon, authenticated;
grant execute on function public.set_active_session_id(new_session_id text) to authenticated;
grant execute on function public.set_active_session_id(new_session_id text) to service_role;

revoke execute on function public.touch_login_streak() from public, anon, authenticated;
grant execute on function public.touch_login_streak() to public;
grant execute on function public.touch_login_streak() to anon;
grant execute on function public.touch_login_streak() to authenticated;
grant execute on function public.touch_login_streak() to service_role;

CREATE TRIGGER hk_comment_identity BEFORE INSERT ON public.comments FOR EACH ROW EXECUTE FUNCTION hk_comment_identity();

CREATE TRIGGER hk_count_lever_pull BEFORE INSERT OR UPDATE ON public.daily_wheel_spins FOR EACH ROW EXECUTE FUNCTION hk_count_lever_pull();

create policy "admin manages bot knowledge" on public.bot_knowledge_items as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "burn read own or admin" on public.burn_paths as PERMISSIVE for SELECT to public using (((user_id = auth.uid()) OR hk_is_admin()));

create policy "admin deletes comments" on public.comments as PERMISSIVE for DELETE to public using (is_admin());

create policy "admin reads all comments" on public.comments as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin updates comments" on public.comments as PERMISSIVE for UPDATE to public using (is_admin()) with check (is_admin());

create policy "insert own comment" on public.comments as PERMISSIVE for INSERT to public with check (((( SELECT auth.uid() AS uid) = user_id) AND (status = ANY (ARRAY['pending'::text, 'approved'::text])) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_vault)))));

create policy "read approved comments" on public.comments as PERMISSIVE for SELECT to public using (((status = 'approved'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_vault)))));

create policy "read own comments" on public.comments as PERMISSIVE for SELECT to public using ((( SELECT auth.uid() AS uid) = user_id));

create policy "admin writes content_lessons" on public.content_lessons as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "content_lessons readable via module/course" on public.content_lessons as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM (modules m
     JOIN courses c ON ((c.id = m.course_id)))
  WHERE ((m.id = content_lessons.module_id) AND content_lessons.is_active AND c.is_active AND has_section_permission(c.section_id))))));

create policy "admin writes courses" on public.courses as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "courses readable with permission" on public.courses as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND has_section_permission(section_id))));

create policy "admin writes daily wheel sentences" on public.daily_wheel_sentences as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "authenticated users read daily wheel sentences" on public.daily_wheel_sentences as PERMISSIVE for SELECT to public using ((auth.uid() IS NOT NULL));

create policy "admin reads all daily wheel spins" on public.daily_wheel_spins as PERMISSIVE for SELECT to public using (is_admin());

create policy "users manage own daily wheel spin" on public.daily_wheel_spins as PERMISSIVE for ALL to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));

create policy "admin reads device alerts" on public.device_alerts as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin updates device alerts" on public.device_alerts as PERMISSIVE for UPDATE to public using (is_admin());

create policy "admin writes device alerts" on public.device_alerts as PERMISSIVE for INSERT to public with check (is_admin());

create policy "admin reads failed master login attempts" on public.failed_master_login_attempts as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin manages free tutorials" on public.free_tutorials as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "admin deletes freedom comments" on public.freedom_comments as PERMISSIVE for DELETE to public using (is_admin());

create policy "admin reads all freedom comments" on public.freedom_comments as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin updates freedom comments" on public.freedom_comments as PERMISSIVE for UPDATE to public using (is_admin()) with check (is_admin());

create policy "insert own freedom comment" on public.freedom_comments as PERMISSIVE for INSERT to public with check (((( SELECT auth.uid() AS uid) = user_id) AND (status = 'pending'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_survival_to_freedom)))));

create policy "read approved freedom comments" on public.freedom_comments as PERMISSIVE for SELECT to public using (((status = 'approved'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_survival_to_freedom)))));

create policy "read own freedom comments" on public.freedom_comments as PERMISSIVE for SELECT to public using ((( SELECT auth.uid() AS uid) = user_id));

create policy "admin writes freedom highlights" on public.freedom_highlights as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "freedom highlights readable with permission" on public.freedom_highlights as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_survival_to_freedom))))));

create policy "admin writes freedom lessons" on public.freedom_lessons as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "freedom lessons readable with permission" on public.freedom_lessons as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_survival_to_freedom))))));

create policy "hk lesson unlock gate" on public.freedom_lessons as RESTRICTIVE for SELECT to public using (((unlock_streak IS NULL) OR ( SELECT hk_is_admin() AS hk_is_admin) OR hk_is_melted('survivalToFreedom'::text, id)));

create policy "admin writes freedom messages" on public.freedom_messages as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "freedom messages readable with permission" on public.freedom_messages as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_survival_to_freedom)))));

create policy "admin manages journal items" on public.journal_saved_items as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "student deletes own journal items" on public.journal_saved_items as PERMISSIVE for DELETE to public using ((student_id = ( SELECT auth.uid() AS uid)));

create policy "student inserts own journal items" on public.journal_saved_items as PERMISSIVE for INSERT to public with check ((student_id = ( SELECT auth.uid() AS uid)));

create policy "student reads own journal items" on public.journal_saved_items as PERMISSIVE for SELECT to public using ((student_id = ( SELECT auth.uid() AS uid)));

create policy "melts read own or admin" on public.lesson_melts as PERMISSIVE for SELECT to public using (((user_id = auth.uid()) OR hk_is_admin()));

create policy "change own rating" on public.lesson_ratings as PERMISSIVE for UPDATE to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check (((( SELECT auth.uid() AS uid) = user_id) AND (is_admin() OR has_section_permission('vault'::text))));

create policy "rate as self" on public.lesson_ratings as PERMISSIVE for INSERT to authenticated with check (((( SELECT auth.uid() AS uid) = user_id) AND (is_admin() OR has_section_permission('vault'::text))));

create policy "read own rating or master" on public.lesson_ratings as PERMISSIVE for SELECT to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT is_admin() AS is_admin)));

create policy "admin reads all login events" on public.login_events as PERMISSIVE for SELECT to public using (is_admin());

create policy "streak read own or admin" on public.login_streaks as PERMISSIVE for SELECT to public using (((user_id = auth.uid()) OR hk_is_admin()));

create policy "admin reads master login alerts" on public.master_login_alerts as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin resolves master login alerts" on public.master_login_alerts as PERMISSIVE for UPDATE to public using (is_admin());

create policy "admin writes modules" on public.modules as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "modules readable via course" on public.modules as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM courses c
  WHERE ((c.id = modules.course_id) AND c.is_active AND has_section_permission(c.section_id))))));

create policy "admin deletes bot knowledge files" on storage.objects as PERMISSIVE for DELETE to public using (((bucket_id = 'bot-knowledge'::text) AND is_admin()));

create policy "admin deletes focus attachments" on storage.objects as PERMISSIVE for DELETE to public using (((bucket_id = 'focus-attachments'::text) AND is_admin()));

create policy "admin deletes lesson thumbs" on storage.objects as PERMISSIVE for DELETE to public using (((bucket_id = 'lesson-thumbs'::text) AND is_admin()));

create policy "admin deletes trail media" on storage.objects as PERMISSIVE for DELETE to public using (((bucket_id = 'trail-media'::text) AND is_admin()));

create policy "admin reads bot knowledge files" on storage.objects as PERMISSIVE for SELECT to public using (((bucket_id = 'bot-knowledge'::text) AND is_admin()));

create policy "admin reads focus attachments" on storage.objects as PERMISSIVE for SELECT to public using (((bucket_id = 'focus-attachments'::text) AND is_admin()));

create policy "admin updates lesson thumbs" on storage.objects as PERMISSIVE for UPDATE to public using (((bucket_id = 'lesson-thumbs'::text) AND is_admin()));

create policy "admin updates trail media" on storage.objects as PERMISSIVE for UPDATE to public using (((bucket_id = 'trail-media'::text) AND is_admin()));

create policy "admin uploads bot knowledge files" on storage.objects as PERMISSIVE for INSERT to public with check (((bucket_id = 'bot-knowledge'::text) AND is_admin()));

create policy "admin uploads focus attachments" on storage.objects as PERMISSIVE for INSERT to public with check (((bucket_id = 'focus-attachments'::text) AND is_admin()));

create policy "admin uploads lesson thumbs" on storage.objects as PERMISSIVE for INSERT to public with check (((bucket_id = 'lesson-thumbs'::text) AND is_admin()));

create policy "admin uploads trail media" on storage.objects as PERMISSIVE for INSERT to public with check (((bucket_id = 'trail-media'::text) AND is_admin()));

create policy "student reads own focus attachments" on storage.objects as PERMISSIVE for SELECT to public using (((bucket_id = 'focus-attachments'::text) AND (EXISTS ( SELECT 1
   FROM student_focus_items f
  WHERE ((f.attachment_path = objects.name) AND (f.student_id = auth.uid()))))));

create policy "trail media readable with section permission" on storage.objects as PERMISSIVE for SELECT to public using (((bucket_id = 'trail-media'::text) AND (is_admin() OR (EXISTS ( SELECT 1
   FROM vault_highlights h
  WHERE (h.is_active AND (h.media_url = ('https://zlxuyvvriwwvvlkbrzgb.supabase.co/storage/v1/object/public/trail-media/'::text || objects.name)) AND has_section_permission('vault'::text)))) OR (EXISTS ( SELECT 1
   FROM freedom_highlights h
  WHERE (h.is_active AND (h.media_url = ('https://zlxuyvvriwwvvlkbrzgb.supabase.co/storage/v1/object/public/trail-media/'::text || objects.name)) AND has_section_permission('survivalToFreedom'::text)))) OR (EXISTS ( SELECT 1
   FROM personal_guidance_highlights h
  WHERE (h.is_active AND (h.media_url = ('https://zlxuyvvriwwvvlkbrzgb.supabase.co/storage/v1/object/public/trail-media/'::text || objects.name)) AND (EXISTS ( SELECT 1
           FROM profiles p
          WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance)))))))));

create policy "admin reads reset events" on public.password_reset_events as PERMISSIVE for SELECT to public using (is_admin());

create policy "user logs own reset" on public.password_reset_events as PERMISSIVE for INSERT to public with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "admin deletes personal guidance comments" on public.personal_guidance_comments as PERMISSIVE for DELETE to public using (is_admin());

create policy "admin reads all personal guidance comments" on public.personal_guidance_comments as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin updates personal guidance comments" on public.personal_guidance_comments as PERMISSIVE for UPDATE to public using (is_admin()) with check (is_admin());

create policy "insert own personal guidance comment" on public.personal_guidance_comments as PERMISSIVE for INSERT to public with check (((auth.uid() = user_id) AND (status = 'pending'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance)))));

create policy "read approved personal guidance comments" on public.personal_guidance_comments as PERMISSIVE for SELECT to public using (((status = 'approved'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance)))));

create policy "read own personal guidance comments" on public.personal_guidance_comments as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));

create policy "admin writes personal guidance highlights" on public.personal_guidance_highlights as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "personal guidance highlights readable with permission" on public.personal_guidance_highlights as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance))))));

create policy "admin writes personal guidance lesson groups" on public.personal_guidance_lesson_groups as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "personal guidance lesson groups readable with permission" on public.personal_guidance_lesson_groups as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance)))));

create policy "admin writes personal guidance lessons" on public.personal_guidance_lessons as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "personal guidance lessons readable with permission" on public.personal_guidance_lessons as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance))))));

create policy "admin writes locked faqs" on public.personal_guidance_locked_faqs as PERMISSIVE for ALL to public using (is_admin());

create policy "authenticated users read locked faqs" on public.personal_guidance_locked_faqs as PERMISSIVE for SELECT to public using ((auth.uid() IS NOT NULL));

create policy "admin writes personal guidance topics" on public.personal_guidance_topics as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "personal guidance topics readable with permission" on public.personal_guidance_topics as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_personal_guidance)))));

create policy "admin manages notebook entries" on public.personal_notebook_entries as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "student deletes own notebook entries" on public.personal_notebook_entries as PERMISSIVE for DELETE to public using ((student_id = auth.uid()));

create policy "student inserts own notebook entries" on public.personal_notebook_entries as PERMISSIVE for INSERT to public with check ((student_id = auth.uid()));

create policy "student reads own notebook entries" on public.personal_notebook_entries as PERMISSIVE for SELECT to public using ((student_id = auth.uid()));

create policy "admin reads all profiles" on public.profiles as PERMISSIVE for SELECT to public using (is_admin());

create policy "admin updates profiles" on public.profiles as PERMISSIVE for UPDATE to public using (is_admin()) with check (is_admin());

create policy "read own profile" on public.profiles as PERMISSIVE for SELECT to public using ((( SELECT auth.uid() AS uid) = id));

create policy "users manage own progress" on public.progress as PERMISSIVE for ALL to public using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "admin writes sections" on public.sections as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "sections readable with permission" on public.sections as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND has_section_permission(id))));

create policy "claims admin delete" on public.streak_claims as PERMISSIVE for DELETE to public using (hk_is_admin());

create policy "claims insert own if earned" on public.streak_claims as PERMISSIVE for INSERT to public with check (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (login_streaks s
     JOIN streak_rewards r ON ((r.id = streak_claims.reward_id)))
  WHERE ((s.user_id = auth.uid()) AND (s.best_streak >= r.days))))));

create policy "claims read own or admin" on public.streak_claims as PERMISSIVE for SELECT to public using (((user_id = auth.uid()) OR hk_is_admin()));

create policy "rewards admin write" on public.streak_rewards as PERMISSIVE for ALL to public using (hk_is_admin()) with check (hk_is_admin());

create policy "rewards read all" on public.streak_rewards as PERMISSIVE for SELECT to public using ((auth.role() = 'authenticated'::text));

create policy "admin manages focus items" on public.student_focus_items as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "student marks own task done" on public.student_focus_items as PERMISSIVE for UPDATE to public using ((student_id = ( SELECT auth.uid() AS uid))) with check ((student_id = ( SELECT auth.uid() AS uid)));

create policy "student reads own focus items" on public.student_focus_items as PERMISSIVE for SELECT to public using ((student_id = ( SELECT auth.uid() AS uid)));

create policy "admin writes vault highlights" on public.vault_highlights as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "vault highlights readable with permission" on public.vault_highlights as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_vault))))));

create policy "admin writes vault lesson groups" on public.vault_lesson_groups as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "vault lesson groups readable with permission" on public.vault_lesson_groups as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_vault)))));

create policy "admin writes vault lessons" on public.vault_lessons as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "hk lesson unlock gate" on public.vault_lessons as RESTRICTIVE for SELECT to public using (((unlock_streak IS NULL) OR ( SELECT hk_is_admin() AS hk_is_admin) OR hk_is_melted('vault'::text, id)));

create policy "vault lessons readable with permission" on public.vault_lessons as PERMISSIVE for SELECT to public using ((is_admin() OR (is_active AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.permission_vault))))));

create policy "admin writes vault topics" on public.vault_topics as PERMISSIVE for ALL to public using (is_admin()) with check (is_admin());

create policy "vault topics readable with permission" on public.vault_topics as PERMISSIVE for SELECT to public using ((is_admin() OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND p.permission_vault)))));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('bot-knowledge','bot-knowledge',false,null,null) on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('focus-attachments','focus-attachments',false,null,null) on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('lesson-thumbs','lesson-thumbs',true,1048576,'{image/webp,image/jpeg,image/png}'::text[]) on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('trail-media','trail-media',false,52428800,null) on conflict (id) do nothing;
