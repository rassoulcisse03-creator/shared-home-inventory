# Test Report

Tests against the acceptance criteria in [SPECIFICATION.md](SPECIFICATION.md) §10. This report records **actual results only**: a test that has not been run says "Not run". A result is never filled in in advance.

## Test environment

| | |
|---|---|
| Date | 3 Dec 2026 (local tests) |
| Commit tested | `2ca3d92` |
| Local URL | http://localhost:3000 |
| Render URL | https://shared-home-inventory.onrender.com (Free plan, Singapore, deployed from `f167533`) |
| PC browser | |
| Smartphone / browser | |
| Test users (labels) | A = Mom, B = Rassoul, C = (temporary, for T13) |

## 1. Automated tests (`npm test`)

They check the server code with a fake Supabase client: authentication, validation, status codes and response shape. They do **not** test RLS or the SQL triggers; those are covered by the manual tests below.

| Date | Environment | Result |
|---|---|---|
| 3 Dec 2026 | macOS, Node 24.15.0, local | 27 tests, 27 pass, 0 fail |

## 2. Manual tests

Data: test data only (spec §8).

| ID | AC | Steps | Expected | Actual result | Pass / Fail |
|---|---|---|---|---|---|
| T01 | AC01 | Open the app while signed out. | Only the login screen is shown. | Not run | |
| T02 | AC01 | `curl -i <URL>/api/items` (no token); same with `-H "Authorization: Bearer a.b.c"`; same for POST, PUT `/api/items/<id>` and DELETE `/api/items/<id>`. | 401 `{"error":"Please sign in."}` for every request. | 3 Dec 2026, local. 12 requests (4 endpoints × no token / `Bearer a.b.c` / a forged unsigned JWT): all returned 401 `{"error":"Please sign in."}`. | Pass |
| T03 | AC01 | Bypass the server: `curl "<SUPABASE_URL>/rest/v1/items?select=*" -H "apikey: <publishable key>"`. | Error 401/42501 "permission denied", or an empty list: no item data. | 3 Dec 2026. GET `items`, GET `profiles` and POST `items` with only the publishable key: all returned 401 `42501 permission denied for table ...`. | Pass |
| T04 | AC02 | Sign in as A, then sign out. Repeat for B. Wrong password once. | Sign-in and sign-out work; wrong password shows "Wrong email or password." | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T05 | AC02 | Look for a Sign Up button. Then call sign-up directly: `curl -X POST "<SUPABASE_URL>/auth/v1/signup" -H "apikey: <publishable key>" -H "Content-Type: application/json" -d '{"email":"new@example.com","password":"Test-12345"}'`. | No Sign Up button. API answers "Signups not allowed for this instance"; no new user under Authentication → Users. | 3 Dec 2026. Sign-up API returned 422 `signup_disabled` "Signups not allowed for this instance". Login screen and dashboard user list checked by MRC: no Sign Up button, no extra user. | Pass |
| T06 | AC03 | A on the smartphone adds `Milk, 2, Fridge, expires 10 Dec`. B on the PC presses Refresh. | B sees Milk × 2, Fridge, expires 10 Dec 2026, "Last changed by <A>". | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. Device not specified: repeat on a real smartphone in T16 (Render). | Pass |
| T07 | AC04 | B edits Milk: quantity 2 → 1. A presses Refresh. | A sees × 1, "Last changed by <B>". | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T08 | AC04 | A presses Delete on an item, then Cancel. Then Delete again and OK. B refreshes. | Cancel keeps the item; OK removes it for both users. | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T09 | AC05 | Add one item in each place. Press All / Fridge / Wardrobe / Cupboard. | Each filter shows only items of that place; All shows everything, sorted by place then name. | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T10 | AC06 | In the form, save with: empty name; name of only spaces; quantity -1; name of 101 characters. With curl, POST `"place":"garage"`. | Each is refused with a clear message next to the field (curl: 400 with `fields.place`). Nothing is saved. | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T11 | AC06 | Add an item named `<b>bold</b><img src=x onerror=alert(1)>`. | The name is shown as that literal text; no bold, no image, no alert. | 3 Dec 2026, local (http://localhost:3000). Done by MRC; reported as working as expected. | Pass |
| T12 | AC07 | Run the checks in DEPLOYMENT.md §6. In the browser, open DevTools → Sources and Network, and search for `sb_secret`, `service_role`, `sk-`. | No secret in the repository or the browser. Only the publishable key is visible (expected). | 3 Dec 2026, local. `.env` is ignored by Git; the only tracked env file is `.env.example`. The real Supabase key appears in no commit. In the whole history, the secret search finds only a fake test placeholder (`sk-secret-value`, replaced in 441c56a) and the search words in this report. Files served to the browser (`/`, `/app.js`, `/styles.css`, `/vendor/supabase.js`, `/api/config`): no secret; the only match is supabase-js library code that checks the key prefix `sb_secret_`. `/api/config` returns only the URL, publishable key and `aiAvailable`. | Pass |
| T13 | §7 (user deletion) | See the detailed steps below. | User deletion succeeds; the user's items stay and show "Unknown"; other users' edits are kept. | Not run | |
| T14 | AC08 | Optional features (F06–F08), when implemented. Then remove `OPENAI_API_KEY` and restart. | Features work; without the key, the inventory still works and the recipe button is hidden. | Not run (not implemented) | |
| T15 | AC09 | Another person (or you, in a new folder) follows README and DEPLOYMENT with a new Supabase project. | The app runs locally and on Render without extra help. | Not run | |
| T16 | — | Repeat T06–T09 on the Render URL on the PC and on the smartphone. | Same results as locally; the layout is readable on the phone and the buttons are easy to tap. | 3 Dec 2026, server checks from the command line only: HTTPS works and HTTP redirects to it (301); `/api/config` returns 200 with public values only; `/api/items` without a token or with a fake token returns 401; the security headers (CSP, nosniff, DENY, no-referrer) are present; no secret in the served files. PC and smartphone on the Render URL: done by MRC on 3 Dec 2026 (steps T06–T09 across both devices); reported as working as expected, including on the phone. | Pass |

### T13: delete a user who has items

Use a third, temporary user C, so that A and B stay available for the other tests.

1. Create user C under **Authentication → Users → Add user** (Auto Confirm User). Give C the label `Temp`:
   `insert into public.profiles (id, label) select id, 'Temp' from auth.users where email = '<C email>';`
2. Create three items:
   - C adds `Test jam` (Cupboard). → created by C, last changed by C
   - C adds `Test rice` (Cupboard); then B edits its quantity. → created by C, last changed by B
   - B adds `Test tea` (Cupboard); then C edits its quantity. → created by B, last changed by C
3. In the SQL Editor, save the state before deletion:
   ```sql
   select name, created_by, updated_by, updated_at from public.items where name like 'Test %' order by name;
   ```
4. Delete user C under **Authentication → Users → … → Delete user**.
5. Run the query from step 3 again, and sign in as B and press **Refresh** (Cupboard filter).

Expected:

| Check | Expected |
|---|---|
| Step 4 | The user is deleted, with no error. |
| `Test jam` | Still there. `created_by` and `updated_by` are null. The app shows "Last changed by Unknown". `updated_at` is the same as in step 3. |
| `Test rice` | Still there. `created_by` is null, `updated_by` is still B. The app shows "Last changed by <B>". `updated_at` is unchanged. |
| `Test tea` | Still there. `created_by` is still B, `updated_by` is null. The app shows "Last changed by Unknown". `updated_at` is unchanged. |
| `profiles` | C's row is gone: `select * from public.profiles;` |
| Afterwards | B can still edit `Test jam`; after that it shows "Last changed by <B>". |

Actual result: Not run

## 3. Known issues and items not done

| Item | Status |
|---|---|
| F06 expiry colours, F07 shopping list, F08 AI recipe | Not implemented (Phase 2) |
| Render deployment | Deployed and tested on PC and smartphone, 3 Dec 2026 |
