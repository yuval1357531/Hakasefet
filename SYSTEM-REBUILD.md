# הכספת — מדריך מערכת מלא ובנייה מחדש

> **לקלוד (או כל מפתח) שקורא את זה בפעם הראשונה:** הקובץ הזה מסביר מה המערכת, איפה כל חלק חי, איך מתחברים כמאסטר, ואיך בונים הכל מאפס אם משהו נעלם. חוקי העבודה הקבועים נמצאים ב-[CLAUDE.md](CLAUDE.md) — לקרוא גם אותו לפני כל שינוי.
>
> עודכן לאחרונה: 2027-01-02. מתאר את הגרסה שבאוויר באותו יום.

---

## 1. מה זו המערכת

**הכספת** היא פלטפורמת קורסים/ליווי סגורה של ג'אוריוס (יובל). תלמידים נכנסים עם משתמש שהמאסטר יוצר להם, ורואים רק את האזורים שיש להם הרשאה אליהם:

| אזור | מזהה בקוד | מה יש בו |
|---|---|---|
| מהישרדות לחופש | `survivalToFreedom` | הקורס המרכזי + **מסלול בערה** (7 צעדים: מבוא, 3 שיעורים, 3 תרגולים) |
| הכספת | `vault` | ספריית שיעורים לפי נושאים, תמונות שיעור, תיקיות בונוס, תגובות, דירוג, "המסה" של שיעורים נעולים |
| ג'אוריוס הבוט | `jauriusBot` | בוט + בסיס ידע |
| ליווי אישי | `personalGuidance` | תמיד מופיע בתפריט; נעול למי שאין הרשאה |
| ניהול המערכת | `admin` | למאסטר בלבד: ניהול משתמשים, היסטוריית כניסות, התראות |

מנגנונים חשובים:
- **ידית יומית + רצף (streak)**: הורדת ידית פעם ביום. הידית ננעלת ל-20 שעות ונפתחת לא לפני חצות (שעון ישראל). לרצף יש 48 שעות "פעילות" עד שהוא נשבר.
- **נוהל שבת**: מיום שישי 18:00 עד שבת 20:00 (שעון ישראל) שעון הרצף קפוא, והזמן שנשאר נשמר. הורדה בשבת נספרת. ההתראה "הרצף שלך עומד להיגמר" לא מוצגת בשבת. ראו [supabase-streak-shabbat.sql](supabase-streak-shabbat.sql).
- **מסלול בערה**: התקדמות לפי ימים, נשמרת ב-`burn_paths`. ראו [supabase-burn-path.sql](supabase-burn-path.sql) ו-`js/chargeDays.js`.
- **תגובות לשיעור** (`js/lessonFeedback.js`, `js/data/commentsStore.js`): עולות מיד בלי אישור. לחיצה על תגובה מציגה "הגב" (עמודה `reply_to`). רק המאסטר מוחק, במצב עריכה. השם ושעת התגובה נקבעים במסד (טריגר `hk_comment_identity`), לא בדפדפן. הליווי האישי נשאר עם מנגנון תגובות נפרד.
- **דירוג שיעור**: 1 עד 5 יהלומים, נפתח אחרי "צפיתי בשיעור". התלמידים מקבלים רק ממוצע (`hk_lesson_rating`), ורק המאסטר רואה כמה דירגו. היהלום הוא `assets/rating/diamond.webp`, מדף הנחיתה.
- **לוח מודעות ועדכונים** (`js/pages/personalArea.js`): עדכונים מהמאסטר + 8 התגובות האחרונות, וכל תגובה פותחת את השיעור שלה. המספר האדום יורד כשפותחים את הלוח ("נראה לאחרונה" נשמר ב-localStorage, לכל מכשיר בנפרד).
- **מהירות** (`js/dataCache.js`): קריאות מהמסד נשמרות בזיכרון הדף. `js/dashboard.js` מצייר מסך מיד מהזיכרון, מרענן ברקע (אירוע `hk:fresh`), זוכר גלילה לכל מסך ומכין את הכספת מראש. כתיבה לטבלה מרעננת אותה. הידית, הרצף והסשן **לעולם לא** נשמרים בזיכרון. האנימציות רצות רק באזור האישי.
- **תמונות שיעור**: `vault_lessons.thumb_url`. המאסטר מעלה מתוך השיעור במצב עריכה ("ערוך תמונת שיעור", נדחס ל-WebP ונשמר ב-bucket `lesson-thumbs`). 5 תמונות (מבוא, 10, 13, 28, 44) הן קבצים ב-`assets/lesson-thumbs/`.
- **תצוגת נטפליקס** (`js/vaultFilms.js`): פילם לכל נושא, זז כל הזמן ולסירוגין ימינה ושמאלה, טופ 8 של כולם (`hk_vault_top`, קבוע לשבועיים) וטופ 5 אישי. **מוסתרת כרגע מהתלמידים, ורק המאסטר רואה את המתג.** לחשוף כשיובל אומר: `NETFLIX_OPEN = true` בתחילת `js/pages/vaultSection.js`.
- **סשן יחיד**: כניסה חדשה עם סיסמה מנתקת מכשיר קודם של אותו משתמש.
- **מצב עריכה / תצוגת תלמיד**: המאסטר עורך תוכן ישירות בתוך הדף (`js/inlineEdit.js`), ויכול לעבור לתצוגת תלמיד.

---

## 2. איפה כל חלק חי

| חלק | איפה | פרטים |
|---|---|---|
| **קוד** | GitHub: `yuval1357531/Hakasefet`, ענף `main` | כל האתר. אין build step, HTML/CSS/JS נטו |
| **אתר חי** | Vercel, פרויקט `hakasefet-vault` (team `jaurius`) | https://hakasefet-vault.vercel.app |
| **מסד נתונים + התחברות + קבצים** | Supabase, פרויקט `zlxuyvvriwwvvlkbrzgb` | https://zlxuyvvriwwvvlkbrzgb.supabase.co |
| **גיבוי מלא** | Google Drive, תיקייה "הכספת - גיבוי מלא - …" | zip של כל הקוד + assets + צילום מסד נתונים + תמונות השיעורים + הזיכרון של קלוד |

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
js/dataCache.js      ← זיכרון מהיר לקריאות מהמסד
js/lessonFeedback.js ← תגובות ודירוג בעמוד שיעור
js/vaultFilms.js     ← תצוגת נטפליקס
js/streak.js, js/streakWarning.js, js/dailyWheel.js, js/chargeDays.js  ← רצף/ידית/מסלול בערה
api/*.js             ← Vercel serverless (דורש service role)
assets/              ← תמונות, סרטון כניסה, מוזיקה, להבה/קרח
tools/backup/        ← pack.py אורז גיבוי, restore.mjs טוען אותו לפרויקט חדש
tools/mockups/       ← הדמיות שלא מחוברות לאתר. instant/ = הדאשבורד האמיתי מול שרת מדומה, לבדיקות בלי התחברות (?role=user|admin&ms=250#/me)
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
   - אחרת: לפתוח פרויקט Supabase חדש ולהריץ פעם אחת את [supabase-full-schema.sql](supabase-full-schema.sql) ב-SQL Editor. הוא יוצר הכל: טבלאות, מפתחות, פונקציות והרשאות, טריגרים, RLS ו-buckets.
   - להחליף את כתובת הפרויקט ואת ה-anon key ב-[js/supabaseClient.js](js/supabaseClient.js), ואת הכתובת בשורת ה-`preconnect` ב-`login.html` וב-`dashboard.html`.
3. **תוכן ומשתמשים**: אחרי פריסת קבצי ה-zip יש תיקייה `_backup/` (פרטית, לא ב-GitHub). הסקריפט [tools/backup/restore.mjs](tools/backup/restore.mjs) טוען אותה בסדר הנכון: חשבונות עם אותו `id`, כל השורות מכל הטבלאות, ותמונות השיעורים:
   ```
   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node tools/backup/restore.mjs _backup/db-data-<תאריך>.json        ← רק מציג
   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node tools/backup/restore.mjs _backup/db-data-<תאריך>.json --go   ← טוען
   ```
   - **סיסמאות לא בגיבוי.** החשבונות נוצרים בלי סיסמה, וצריך לקבוע לכל אחד חדשה דרך "ניהול משתמשים" או Supabase Auth.
   - אם כתובת הפרויקט השתנתה, לעדכן את תמונות השיעורים ב-SQL Editor:
     ```sql
     update public.vault_lessons set thumb_url = replace(thumb_url, 'https://zlxuyvvriwwvvlkbrzgb.supabase.co', 'https://<הפרויקט החדש>.supabase.co');
     ```
   - הסקריפט נבדק מול שרת מדומה (כל השורות, החשבונות והתמונות נשלחו בסדר הנכון). שחזור מלא לפרויקט Supabase אמיתי עוד לא נוסה.
4. **קבצים פרטיים ב-Supabase Storage**: 17 קבצים ב-`trail-media` (כ-110MB) וקובץ אחד ב-`focus-attachments` חיים רק ב-Supabase ולא בגיבוי. אם הפרויקט נמחק, צריך להעלות אותם מחדש מהמקור, דרך מצב העריכה. סרטוני השיעורים יושבים בנגן חיצוני.
5. **Vercel**: לחבר את התיקייה (`npx vercel link`), להגדיר את 2 משתני הסביבה (סעיף 2), ולפרוס.
6. **מאסטר**: ליצור משתמש, ואז `update profiles set is_admin = true …` (סעיף 3).

---

## 6. פריסה (תקציר מ-CLAUDE.md)

- **Preview** (ברירת מחדל): `npx vercel deploy`, קישור זמני.
- **Production**: `npx vercel deploy --prod` **רק** כשיובל אומר במפורש "תעלה לכולם" או משהו דומה.
- הרצה מקומית: `serve.ps1`, או `.claude/launch.json`.

---

## 7. איך עושים גיבוי חדש

1. **מבנה**: לייצא מחדש את `supabase-full-schema.sql` מהמסד החי (קטלוג Postgres: טבלאות, מפתחות, אינדקסים, פונקציות והרשאות, טריגרים, policies, buckets), ולעדכן את הקובץ הזה.
2. **נתונים**: לייצא כל טבלה ב-`public` ל-JSON אחד, `{ "<טבלה>": [שורות] }`, לתיקייה **מחוץ** ל-git. להוסיף לידה `lesson-thumbs/` ו-`extra/`.
3. **אריזה**, אחרי commit: `python tools/backup/pack.py <תיקיית פלט> <התיקייה הפרטית> v<תאריך>-<commit>`. הקבצים עד 7MB, המקסימום ש-connector של Drive מקבל.
4. להעלות לתיקייה חדשה בדרייב עם "התחל כאן", CLAUDE.md, הקובץ הזה והזיכרון. רק אחרי שהכל עלה, להעביר את הגיבוי הקודם לאשפה.

ה-GitHub **ציבורי**, לכן נתונים, זיכרון וסרטוני מקור הולכים רק לדרייב.
