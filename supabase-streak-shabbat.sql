-- שבת ברצף הידית
-- ---------------------------------------------------------------
-- * משישי 18:00 עד שבת 20:00 (שעון ישראל) השעון של הרצף עוצר.
-- * מה שנשאר בכניסת שבת נשאר גם במוצאי שבת (נשארו 4 שעות? במוצ"ש עדיין 4).
-- * משיכה בשבת נרשמת ונספרת כרגיל (נעילת 20 השעות לא משתנה).

-- שלב 1 (הוחל 13.12): פונקציית העזר. span שעות "פעילות" מ-p, בדילוג על השבתות.
create or replace function public.hk_streak_deadline(p timestamptz, span interval default interval '48 hours')
returns timestamptz language plpgsql stable set search_path to 'public' as $$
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
    if ((fri - 6) + time '20:00') at time zone 'Asia/Jerusalem' > t then
      fri := fri - 7;
    end if;
    s := (fri + time '18:00') at time zone 'Asia/Jerusalem';
    e := ((fri + 1) + time '20:00') at time zone 'Asia/Jerusalem';
    if t >= s then
      t := e;
    elsif t + remaining <= s then
      return t + remaining;
    else
      remaining := remaining - (s - t);
      t := e;
    end if;
  end loop;
end;
$$;
revoke all on function public.hk_streak_deadline(timestamptz, interval) from public, anon, authenticated;

-- שלב 2 (הוחל 13.12): חובר לספירה. ב-hk_count_lever_pull (supabase-streak-lever.sql)
-- להחליף את השורה
--     deadline_at = now() + interval '48 hours',
-- בשורה
--     deadline_at = hk_streak_deadline(now()),
-- ולהאריך רצפים חיים שכבר עוברים דרך השבת הקרובה:
--   update public.login_streaks
--      set deadline_at = greatest(deadline_at, hk_streak_deadline(last_pull_at))
--    where deadline_at > now() and last_pull_at is not null;
