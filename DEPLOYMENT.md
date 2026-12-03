# Deployment

These steps set up Shared Home Inventory from nothing: Supabase, then a local run, then Render. Follow them in order.

You need:
- a GitHub account, with this repository (or your fork of it)
- a free Supabase account: https://supabase.com
- a free Render account: https://render.com
- Node.js 20 or later and Git on your computer

## 1. Create the Supabase project

1. In Supabase, click **New project**. Choose a name, a database password (keep it private; the app does not use it) and a region close to you (for example Tokyo).
2. Wait until the project is ready.
3. Open **Project Settings → API Keys** and write down:
   - the **Project URL** (`https://<ref>.supabase.co`, also shown under **Project Settings → Data API**)
   - the **Publishable key** (`sb_publishable_...`)

   Do **not** copy the secret or service-role key. The app never uses it.

## 2. Apply the database migration

1. Open **SQL Editor → New query**.
2. Paste the whole content of [supabase/migrations/001_core.sql](supabase/migrations/001_core.sql) and click **Run**.
3. You should see "Success. No rows returned". The script runs as one transaction, so if there is an error, nothing is created. Fix the problem and run it again.
4. Check under **Table Editor**: the tables `items` and `profiles` exist, and both show **RLS enabled**.

## 3. Turn off public sign-up

1. Open **Authentication → Sign In / Providers**.
2. Under **User Signups**, turn **Allow new users to sign up** off and save.
3. Leave the **Email** provider turned on.

## 4. Create the family accounts

1. Open **Authentication → Users → Add user → Create new user**.
2. Enter an email and a password, and tick **Auto Confirm User**.
3. Repeat for the second user (spec: at least two test users).
4. In **SQL Editor**, give each user a short label. Replace the emails and labels with yours:

   ```sql
   insert into public.profiles (id, label)
   select id, 'Mom' from auth.users where email = 'user-a@example.com'
   union all
   select id, 'Rassoul' from auth.users where email = 'user-b@example.com';
   ```

5. Check that each user has a label:

   ```sql
   select p.label, u.email from public.profiles p join auth.users u on u.id = p.id;
   ```

   A user without a label can still use the app, but is shown as "Unknown".

## 5. Run locally

```bash
git clone https://github.com/rassoulcisse03-creator/shared-home-inventory.git
cd shared-home-inventory
npm install
cp .env.example .env
```

Edit `.env`:

```
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
OPENAI_API_KEY=
OPENAI_MODEL=
```

Then:

```bash
npm test     # automated tests (do not need Supabase)
npm start    # "Shared Home Inventory listening on http://localhost:3000"
```

Open http://localhost:3000 and sign in with one of the users from step 4.

If the server stops with "Missing environment variable(s)", `.env` is missing a value or is in the wrong folder.

## 6. Check that no secret is committed

```bash
git status --short           # .env must NOT be listed
git check-ignore .env        # must print ".env"
git ls-files | grep -i env   # must print only ".env.example"
git grep -n -E "sb_secret_|service_role|sk-[A-Za-z0-9]" -- . ':!DEPLOYMENT.md' ':!TEST_REPORT.md'   # must print nothing
```

The publishable key is not a secret (the browser receives it from `/api/config`), but keep it out of the repository anyway: it belongs in `.env`.

Then commit and push:

```bash
git push origin main
```

## 7. Deploy on Render

1. In Render, click **New → Web Service**, connect GitHub, and choose this repository.
2. Settings:

   | Setting | Value |
   |---|---|
   | Language | Node |
   | Branch | `main` |
   | Build Command | `npm ci` |
   | Start Command | `npm start` |
   | Instance type | Free |
   | Health Check Path (under Advanced) | `/api/config` |

3. **Environment Variables**: add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` with the same values as in `.env`. Do not set `PORT`; Render sets it, and the app listens on `0.0.0.0:$PORT`. Leave out `OPENAI_API_KEY` until F08 is implemented.
4. Click **Create Web Service** and wait until the log shows `Shared Home Inventory listening on ...` and the status is **Live**.
5. Open the `https://<name>.onrender.com` URL.

Render redeploys automatically on each push to `main`.

On the free plan, the service sleeps after about 15 minutes without traffic, so the first request after that can take around a minute.

## 8. Check the deployment

1. Open the Render URL on a PC and on a smartphone. The login screen appears, with no Sign Up button.
2. Sign in as user A on the phone and add `Milk, 2, Fridge, expires 10 Dec`.
3. Sign in as user B on the PC and press **Refresh**: the milk appears, with "Last changed by" showing A's label.
4. Run the tests in TEST_REPORT.md and record the actual results.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Wrong email or password." | Check the user exists and is confirmed (step 4). |
| The list shows "Please sign in." right after sign-in | `SUPABASE_URL` or the key in `.env` / Render belongs to another project. |
| Saving an item gives "Not allowed." | The migration was not fully applied. Run step 2 again on a new project, or check the policies under **Authentication → Policies**. |
| Authors shown as "Unknown" | No `profiles` row for that user (step 4.4). |
| Render deploy fails at `npm ci` | `package-lock.json` is missing or out of date: run `npm install` locally, then commit the lockfile. |
