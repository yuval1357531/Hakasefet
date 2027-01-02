-- תגובות בלי אישור + דירוג יהלומים לשיעורי הכספת. תוספות בלבד.

-- 1. A comment may now go up right away ('approved'); 'pending' stays valid
--    for older open tabs.
drop policy if exists "insert own comment" on public.comments;
create policy "insert own comment" on public.comments for insert
  with check (
    (select auth.uid()) = user_id
    and status in ('pending', 'approved')
    and exists (select 1 from profiles p where p.id = (select auth.uid()) and p.permission_vault)
  );

-- 2. With no approval step, the name and the time come from the server, so
--    nobody can post under someone else's name.
create or replace function public.hk_comment_identity()
returns trigger language plpgsql security definer set search_path to 'public' as $$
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
end $$;
revoke execute on function public.hk_comment_identity() from public, anon, authenticated;
drop trigger if exists hk_comment_identity on public.comments;
create trigger hk_comment_identity before insert on public.comments
  for each row execute function public.hk_comment_identity();

-- 3. Diamond rating: one row per user per lesson. Each user sees only their
--    own; the master sees all.
create table if not exists public.lesson_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null references public.vault_lessons(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index if not exists lesson_ratings_lesson_idx on public.lesson_ratings (lesson_id);
alter table public.lesson_ratings enable row level security;
revoke all on public.lesson_ratings from anon;
grant select, insert, update on public.lesson_ratings to authenticated;
drop policy if exists "read own rating or master" on public.lesson_ratings;
create policy "read own rating or master" on public.lesson_ratings for select to authenticated
  using ((select auth.uid()) = user_id or (select is_admin()));
drop policy if exists "rate as self" on public.lesson_ratings;
create policy "rate as self" on public.lesson_ratings for insert to authenticated
  with check ((select auth.uid()) = user_id and (is_admin() or has_section_permission('vault')));
drop policy if exists "change own rating" on public.lesson_ratings;
create policy "change own rating" on public.lesson_ratings for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (is_admin() or has_section_permission('vault')));

-- 4. Replies: which comment this one answers (same lesson only).
alter table public.comments add column if not exists reply_to uuid references public.comments(id) on delete set null;
create index if not exists comments_reply_to_idx on public.comments (reply_to);

-- 5. Students see only a lesson's average, never how many people voted.
create or replace function public.hk_lesson_rating(p_lesson text)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select round(avg(r.rating), 2) from lesson_ratings r
   where r.lesson_id = p_lesson and (hk_is_admin() or has_section_permission('vault'));
$$;
revoke execute on function public.hk_lesson_rating(text) from public, anon;
grant execute on function public.hk_lesson_rating(text) to authenticated;
