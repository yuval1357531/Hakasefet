# הכספת — מדריך מערכת מלא ובנייה מחדש

> **לקלוד (או כל מפתח) שקורא את זה בפעם הראשונה:** הקובץ הזה מסביר מה המערכת, איפה כל חלק חי, איך מתחברים כמאסטר, ואיך בונים הכל מאפס אם משהו נעלם. חוקי העבודה הקבועים נמצאים ב-[CLAUDE.md](CLAUDE.md) — לקרוא גם אותו לפני כל שינוי.
>
> עודכן לאחרונה: 2026-12-15.

---

## 1. מה זו המערכת

**הכספת** היא פלטפורמת קורסים/ליווי סגורה של ג'אוריוס (יובל). תלמידים נכנסים עם משתמש שהמאסטר יוצר להם, ורואים רק את האזורים שיש להם הרשאה אליהם:

| אזור | מזהה בקוד | מה יש בו |
|---|---|---|
| מהישרדות לחופש | `survivalToFreedom` | הקורס המרכזי + **מסלול בערה** (7 צעדים: מבוא, 3 שיעורים, 3 תרגולים) |
| הכספת | `vault` | ספריית שיעורים לפי נושאים, "המסה" של שיעורים נעולים |
| ג'אוריוס הבוט | `jauriusBot` | בוט + בסיס ידע |
| ליווי אישי | `personalGuidance` | תמיד מופיע בתפריט; נעול למי שאין הרשאה |
| ניהול המערכת | `admin` | למאסטר בלבד: ניהול משתמשים, היסטוריית כניסות, התראות |

מנגנונים חשובים:
- **ידית יומית + רצף (streak)**: הורדת ידית פעם ביום. הידית ננעלת ל-20 שעות ונפתחת לא לפני חצות (שעון ישראל). לרצף יש 48 שעות "פעילות" עד שהוא נשבר.
- **נוהל שבת**: מיום שישי 18:00 עד שבת 20:00 (שעון ישראל) שעון הרצף קפוא, והזמן שנשאר נשמר. הורדה בשבת נספרת. ההתראה "הרצף שלך עומד להיגמר" לא מוצגת בשבת. ראו [supabase-streak-shabbat.sql](supabase-streak-shabbat.sql).
- **מסלול בערה**: התקדמות לפי ימים, נשמרת ב-`burn_paths`. ראו [supabase-burn-path.sql](supabase-burn-path.sql) ו-`js/chargeDays.js`.
- **סשן יחיד**: כניסה חדשה עם סיסמה מנתקת מכשיר קודם של אותו משתמש.
- **מצב עריכה / תצוגת תלמיד**: המאסטר עורך תוכן ישירות בתוך הדף (`js/inlineEdit.js`), ויכול לעבור לתצוגת תלמיד.

---

## 2. איפה כל חלק חי

| חלק | איפה | פרטים |
|---|---|---|
| **קוד** | GitHub: `yuval1357531/Hakasefet`, ענף `main` | כל האתר. אין build step, HTML/CSS/JS נטו |
| **אתר חי** | Vercel, פרויקט `hakasefet-vault` (team `jaurius`) | https://hakasefet-vault.vercel.app |
| **מסד נתונים + התחברות + קבצים** | Supabase, פרויקט `zlxuyvvriwwvvlkbrzgb` | https://zlxuyvvriwwvvlkbrzgb.supabase.co |
| **גיבוי מלא** | Google Drive, תיקייה "הכספת - גיבוי מלא - …" | zip של כל הקוד + assets + צילום מסד נתונים |

### הסודות — איפה הם (לא שמורים בקוד ולא בגיבוי)
- **`SUPABASE_URL`** ו-**`SUPABASE_SERVICE_ROLE_KEY`** — מוגדרים כ-Environment Variables בפרויקט ב-Vercel (Settings → Environment Variables). המפתח עצמו נמצא ב-Supabase → Project Settings → API → `service_role`. משמשים רק את קבצי `api/*.js` (יצירה/מחיקה של משתמשים, איפוס סיסמה וכו').
- מפתח ה-`anon` של Supabase **ציבורי בכוונה** ונמצא ב-[js/supabaseClient.js](js/supabaseClient.js). האבטחה האמיתית היא RLS על כל טבלה.
- **סיסמת המאסטר לא שמורה בשום קובץ.** היא אצל יובל.

---

## 3. התחברות כמאסטר

- **מאסטר = שורה ב-`profiles` עם `is_admin = true`.** ב-[js/auth.js](js/auth.js) זה הופך ל-`session.role === 'admin'`. בצד השרת הפונקציה `is_admin()` במסד בודקת את אותו דבר, וכל מדיניות RLS של ניהול נשענת עליה.
- נכנסים ב-https://hakasefet-vault.vercel.app/login.html עם המייל והסיסמה של חשבון המאסטר.
- **שכחת סיסמה**: Supabase Dashboard → Authentication → Users → החשבון → Send password recovery / Reset password.
- **להפוך משתמש קיים למאסטר** (ב-SQL Editor של Supabase):
  ```sql
  update public.profiles set is_admin = true where email = '<המייל>';
  ```
- כניסות כושלות למאסטר נרשמות (`failed_master_login_attempts`) ויש cooldown (`api/check-login-cooldown.js`). המאסטר לעולם לא ננעל בגלל תאריך תפוגה.

### גישה של קלוד לכלים
קלוד עובד דרך connectors (Supabase, Vercel, Google Drive) ודרך `npx vercel` מהתיקייה המקומית. אם connector לא מחובר, צריך לחבר אותו מחדש באפליקציית Claude. **אסור לשמור סיסמאות או מפתחות בקבצים.**

---

## 4. מבנה הקוד

```
index.html / login.html / dashboard.html / free.html   ← דפים
css/theme.css        ← טוקנים משותפים (שינוי כאן משפיע על כל האתר!)
css/dashboard.css    ← עיצוב הדאשבורד
js/auth.js           ← התחברות, סשן, הרשאות (רגיש!)
js/router.js, js/sections.config.js  ← ניווט פנימי
js/dashboard.js      ← מסגרת: סיידבר, טופ-בר
js/data/*Store.js    ← גישה לנתונים לפי תחום
js/pages/*.js        ← המסכים
js/streak.js, js/streakWarning.js, js/dailyWheel.js, js/chargeDays.js  ← רצף/ידית/מסלול בערה
api/*.js             ← Vercel serverless (דורש service role)
assets/              ← תמונות, סרטון כניסה, מוזיקה, להבה/קרח
tools/flame/         ← כלי עבודה לרינדור הלהבה/האבן (לא חלק מהאתר החי)
supabase-*.sql       ← תיעוד SQL לפי נושא
supabase-full-schema.sql  ← צילום מלא של מבנה המסד (הכי חשוב לבנייה מחדש)
```

---

## 5. בנייה מחדש מאפס

אם הכל נעלם ויש רק את ה-GitHub או את הגיבוי מהדרייב:

1. **קוד**: `git clone https://github.com/yuval1357531/Hakasefet.git`, או לפרוס את ה-zip מהדרייב.
2. **מסד נתונים**:
   - אם פרויקט Supabase `zlxuyvvriwwvvlkbrzgb` עדיין קיים, אין מה לעשות.
   - אחרת: לפתוח פרויקט Supabase חדש ולהריץ את [supabase-full-schema.sql](supabase-full-schema.sql) ב-SQL Editor. הוא יוצר את כל הטבלאות, הפונקציות, הטריגרים, מדיניות ה-RLS וה-buckets.
   - לעדכן את `SUPABASE_URL` ו-`SUPABASE_ANON_KEY` ב-[js/supabaseClient.js](js/supabaseClient.js).
3. **תוכן ומשתמשים**: הגיבוי בדרייב כולל `db-data-<תאריך>.json` עם כל השורות מכל טבלה, כולל שיעורים, נושאים, משפטי הידית, רצפים ופרופילים. אפשר לטעון אותו חזרה עם סקריפט קצר (insert לפי טבלה, קודם טבלאות שאחרות מפנות אליהן: `profiles`, `courses`, `modules`, `vault_topics`, `vault_lessons`…).
   - חשבונות ההתחברות עצמם (`auth.users`, כולל סיסמאות) **לא** בגיבוי. צריך ליצור את המשתמשים מחדש דרך "ניהול משתמשים" באתר, או ב-Supabase Auth. ה-`id` של המשתמש החדש צריך להתאים לשורה ב-`profiles`.
4. **קבצים ב-Supabase Storage**: הסרטונים של `trail-media` (כ-17 קבצים, כ-110MB) וקבצים מצורפים של התלמידים חיים רק ב-Supabase Storage ולא בגיבוי הזה. אם הפרויקט נמחק, צריך להעלות אותם מחדש מהמקור, דרך מצב העריכה באתר.
5. **Vercel**: לחבר את התיקייה (`npx vercel link`), להגדיר את 2 משתני הסביבה (סעיף 2), ולפרוס.
6. **מאסטר**: ליצור משתמש, ואז `update profiles set is_admin = true …` (סעיף 3).

---

## 6. פריסה (תקציר מ-CLAUDE.md)

- **Preview** (ברירת מחדל): `npx vercel deploy`, קישור זמני.
- **Production**: `npx vercel deploy --prod` **רק** כשיובל אומר במפורש "תעלה לכולם" או משהו דומה.
- הרצה מקומית: `serve.ps1`, או `.claude/launch.json`.
