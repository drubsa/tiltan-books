# ניהול האתר (/admin/) – הגדרה

לוח ניהול בעברית ב-`/admin/`: עריכת ספרים (כולל כריכות) צפייה/ניהול הזמנות, ותיבת הודעות (פניות מהאתר ומענה במייל). הדף אינו מופיע ב-sitemap, חסום ב-robots.txt ומסומן `noindex, nofollow`.

## ארכיטקטורה

- **דף**: `src/pages/admin/index.astro` + `public/admin-app.js` (JS רגיל, בלי תלויות).
- **API** (פונקציות Vercel, `api/admin/*`): `login`, `logout`, `me`, `orders`, `books`. כולן דורשות עוגיית סשן חתומה (HttpOnly, Secure, SameSite=Strict, 12 שעות); בקשות משנות מצב בודקות גם `Origin`.
- **הזמנות**: נשמרות כקובץ JSON פרטי לכל הזמנה ב-**Vercel Blob (private)** תחת `orders/…`, דרך `api/_lib/orders-store.js` (REST ב-fetch). השמירה מתבצעת אחרי תשלום PayPal מוצלח ואחרי הזמנה ידנית, היא לא חוסמת ולא מפילה את ההזמנה: אם האחסון לא מוגדר או נכשל – המייל והתשובה ללקוח ממשיכים כרגיל.
- **הודעות** (טאב "הודעות"): כל שיחה נשמרת כקובץ JSON פרטי ב-Blob תחת `messages/<id>.json` (`api/_lib/messages-store.js`, אותו אחסון והרשאות כמו ההזמנות; הפונקציות המשותפות ב-`api/_lib/blob.js`). פנייה מטופס יצירת הקשר נשמרת רק **אחרי** שהמייל להתראה נשלח בהצלחה, לא חוסמת ולא משנה את התשובה לגולש; אם יש כבר שיחה פתוחה מאותה כתובת דוא״ל – ההודעה מתווספת אליה. מענה מהלוח נשלח דרך Resend (`RESEND_API_KEY`) מכתובת `ORDER_FROM_EMAIL` עם Reply-To ל-`ORDER_NOTIFY_EMAIL` (ברירת מחדל Tiltanbooks@gmail.com), כך שתשובות הלקוח מגיעות לתיבת ה-Gmail ולא נקלטות בלוח. אם שליחת המייל נכשלת – ההודעה לא נשמרת בשיחה. הודעות שנכנסו ישירות למייל לא מופיעות בלוח.
- **ספרים**: קריאה וכתיבה של `src/data/books.json` ושל `src/assets/covers/` ב-GitHub (Git Data API) בקומיט אחד ל-`main`. ה-push מפעיל פריסה אוטומטית ב-Vercel והשינוי עולה תוך כדקה.

## משתני סביבה (Vercel → Settings → Environment Variables)

| משתנה | חובה | הסבר |
|---|---|---|
| `ADMIN_PASSWORD` | כן | סיסמת הכניסה. בלעדיה `/api/admin/*` מחזיר 503. החלפת הסיסמה מנתקת את כל הסשנים (אלא אם הוגדר `ADMIN_SESSION_SECRET`). |
| `ADMIN_SESSION_SECRET` | לא | מפתח חתימה נפרד לעוגיות (מחרוזת אקראית ארוכה). |
| `BLOB_READ_WRITE_TOKEN` | להזמנות | נוסף אוטומטית כשמחברים לפרויקט Blob store **פרטי** (Storage → Create → Blob → Private). |
| `GITHUB_ADMIN_TOKEN` | לעריכת ספרים | Fine-grained PAT על הריפו `drubsa/tiltan-books` בלבד, הרשאה **Contents: Read and write**. |
| `GITHUB_ADMIN_REPO`, `GITHUB_ADMIN_BRANCH` | לא | ברירת מחדל `drubsa/tiltan-books`, `main`. |

אין לשמור סיסמאות/טוקנים בריפו (הוא ציבורי). קבצי `.env*` ו-`.admin-local/` נמצאים ב-`.gitignore`.

## הרצה מקומית

```bash
npm run build
export ADMIN_PASSWORD='בחרו-סיסמה-לבדיקה'
export ADMIN_LOCAL_STORE_DIR=.admin-local/orders   # אחסון הזמנות בקבצים, לבדיקות בלבד
node scripts/admin-seed-orders.mjs                  # 8 הזמנות לדוגמה (נתונים בדויים)
node scripts/admin-seed-messages.mjs                # 6 שיחות לדוגמה (נתונים בדויים) ב-.admin-local/messages
node scripts/admin-dev-server.mjs 4321              # http://localhost:4321/admin/
```

בלי `RESEND_API_KEY` ועם `ADMIN_LOCAL_STORE_DIR` מענה/הודעה חדשה מדומים (לא נשלח מייל אמיתי); בפרודקשן בלי המפתח מוחזרת שגיאה.

בלי `GITHUB_ADMIN_TOKEN` רשימת הספרים נקראת מהקובץ המקומי והשמירה מושבתת. עם טוקן אמיתי, שמירה **תבצע קומיט אמיתי ל-main** – היזהרו.

## הערות

- תמונות כריכה: JPG/PNG/WebP עד 3MB (תמונות גדולות מוקטנות בדפדפן). שם הקובץ: `p<id>.<סיומת>`.
- ספר חדש מקבל `id` מהצורה `n<timestamp>`, ו-slug שהוזן (אותיות קטנות, ספרות ומקפים) או `book-<id>`.
- תמונה ממוזערת של ספר חדש תופיע ברשימה אחרי הבנייה הבאה של האתר.
- קריאות מ-Blob נשלחות עם `?cache=0`, כך שעדכונים מופיעים מיד (ללא מטמון CDN).
- הגבלת ניסיונות כניסה (8 ב-15 דקות לכל IP) היא בזיכרון של המופע בלבד (best-effort).
