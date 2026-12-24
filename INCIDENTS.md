
 # Incident Reports — Lead Desk

## Incident 1: Late-night leads missing from the morning summary
- **Reported issue:** Leads submitted late at night were missing from the 9:00 AM IST daily digest email sent to the sales head.
- **How I found it:** I inspected `digestWindow()` in `server/lib/digest.js` alongside the production note stating that the API runs on AWS Lambda and the scheduler triggers at 9:00 AM IST.
- **What caused it:** In `digestWindow()`, `end` explicitly included the IST timezone offset (`new Date(`${ymd}T23:59:59.999+05:30`)`), while `start` omitted it (`new Date(`${ymd}T00:00:00`)`). When the server runs with `TZ=UTC` (the default on AWS Lambda), `start` was parsed as `00:00:00 UTC` (`05:30 AM IST`) instead of `00:00:00 IST`. Any lead submitted between 12:00 AM and 5:29 AM IST fell outside the query window and was excluded.
- **How I fixed it:**
  - Updated `start` in `server/lib/digest.js` to explicitly include `+05:30` (`new Date(`${ymd}T00:00:00.000+05:30`)`) so both boundaries are timezone-independent.
  - Added a regression test in `test/digest.test.js` that sets `TZ=UTC` and verifies leads submitted after midnight IST are included in the digest.

---

## Incident 2: "Leads today" counter randomly dropping to zero in production
- **Reported issue:** The dashboard's "Leads today" counter worked locally but occasionally reset to `0` on the live site.
- **How I found it:** I traced `GET /api/stats` and `POST /api/leads` in `server/app.js` and cross-referenced them with the production architecture notes on AWS Lambda scaling and cold starts.
- **What caused it:** `leadsToday` and `counterDay` were stored in process-local in-memory variables. In production, AWS Lambda runs multiple concurrent containers and freezes or shuts down idle ones, resetting `leadsToday` to `0` on cold starts or when traffic routes to another container. Additionally, `toDateString()` relied on the host's local timezone rather than IST.
- **How I fixed it:**
  - Removed the in-memory `leadsToday` and `counterDay` variables from `server/app.js`.
  - Updated `GET /api/stats` to query SQLite directly for leads created within the current IST day (`00:00:00.000+05:30` to `23:59:59.999+05:30`).
  - Added `test/stats.test.js` to verify the count persists across separate server instances sharing the same database.

---

## Incident 3: Leads list takes several seconds to load
- **Reported issue:** `GET /api/leads` became noticeably slow (several seconds) once the database accumulated a few hundred leads.
- **How I found it:** I reviewed the `GET /api/leads` route in `server/app.js` while factoring in the production note that every database query incurs a ~10 ms network round-trip.
- **What caused it:** An N+1 query bottleneck. After fetching the matching leads, the handler iterated over every lead and executed two additional queries (`SELECT name FROM users` and `SELECT COUNT(*) FROM notes`), resulting in `1 + 2N` round trips (~600+ queries for 300 leads, or ~6+ seconds of network latency).
- **How I fixed it:**
  - Replaced the per-lead loop queries in `server/app.js` with a single SQL query using `LEFT JOIN users`, `LEFT JOIN notes`, and `GROUP BY leads.id`.
  - Added a query-count test in `test/leads.test.js` confirming `GET /api/leads` executes in constant queries regardless of how many leads exist.

---

## Incident 4: Sales manager able to view Accounts team leads
- **Reported issue:** A manager on the `sales` team could see leads assigned to the `accounts` team.
- **How I found it:** I inspected `leadScope()` in `server/lib/access.js` and compared its logic against the role permissions documented in the file header.
- **What caused it:** `leadScope()` grouped `manager` with `admin` (`if (user.role === 'admin' || user.role === 'manager') return { where: '1 = 1', params: [] };`), granting managers unrestricted global visibility across all teams instead of restricting them to their own team.
- **How I fixed it:**
  - Separated the `manager` condition in `server/lib/access.js` to filter by `leads.team = ?` using `user.team`.
  - Added `test/access.test.js` verifying that a `sales` manager sees `sales` leads and cannot see `accounts` leads.

---

## Incident 5: Notes on every lead show up empty after the latest migration
- **Reported issue:** Following migration `003_notes_content.sql`, existing notes on leads rendered empty.
- **How I found it:** I compared `server/migrations/003_notes_content.sql` with the `GET /api/leads/:id` query in `server/app.js`.
- **What caused it:** Migration `003` added a nullable `content` column and executed `UPDATE notes SET content = body WHERE content IS NOT NULL;`. Because every newly added `content` cell defaulted to `NULL`, the `WHERE` filter matched zero rows, leaving `content` as `NULL` while `GET /api/leads/:id` selected `notes.content AS text`.
- **How I fixed it:**
  - Kept already-applied migration `003` untouched (per migration rules) and added forward migration `server/migrations/004_backfill_notes_content.sql` (`UPDATE notes SET content = body WHERE content IS NULL;`).
  - Updated `GET /api/leads/:id` in `server/app.js` to use `COALESCE(notes.content, notes.body) AS text` as a safe fallback.
  - Added `test/notes.test.js` verifying that legacy notes with `NULL` content still render their `body` text.

---

## Incident 6: Duplicate thank-you emails and duplicate leads on slow connections
- **Reported issue:** Mobile users on slow connections tapping "Send" multiple times created duplicate leads and received duplicate thank-you emails.
- **How I found it:** I traced form submission in `web/src/EnquiryForm.jsx` and the `POST /api/leads` handler in `server/app.js`.
- **What caused it:** Although `EnquiryForm.jsx` generated a `submission_id`, the submit button remained enabled while the request was in flight, allowing repeated taps to send duplicate requests. On the backend, `POST /api/leads` ignored `submission_id` uniqueness, lacked a database unique constraint, and dispatched the thank-you email *before* inserting the lead.
- **How I fixed it:**
  - Disabled the submit button in `web/src/EnquiryForm.jsx` while a submission is in progress (`disabled={submitting}`).
  - Added a unique partial index on `leads(submission_id)` via `server/migrations/005_unique_submission_id.sql`.
  - Updated `POST /api/leads` in `server/app.js` to insert the lead first and return the existing lead without resending an email if `submission_id` already exists (handling both sequential retries and concurrent race conditions).
  - Added `test/dedupe.test.js` simulating simultaneous duplicate `POST /api/leads` requests and verifying only one lead and one email are created.
