-- "טופ 8 של כולם" in the vault's Netflix view. One fixed list per fortnight, starting on
-- a Sunday: the first visit of a new fortnight ranks the lessons by how many people opened
-- them in the last 14 days (all-time openings break ties) and keeps the list until the next.
-- Only lesson ids leave the server; the table itself is closed to everyone.
create table if not exists public.vault_top_periods (
  period_start date not null,
  lesson_ids text[] not null,
  source text not null default 'portal',
  constraint vault_top_periods_pkey PRIMARY KEY (period_start)
);
alter table public.vault_top_periods enable row level security;
revoke all on table public.vault_top_periods from anon, authenticated;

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
revoke all on function public.hk_vault_top() from public, anon;
grant execute on function public.hk_vault_top() to authenticated;
