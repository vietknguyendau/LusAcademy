# LU's Academy: Setup Guide (Phase 1)

Do these steps in order. Each one says where to click. Plan on about 60–90 minutes the first time.

> **What's verified and what isn't.** The SQL migrations and the 32 security tests ran against PostgreSQL 16. Type checking, unit tests and a production build passed. The sign-in screens were rendered in a headless browser. **Real SMS sign-in has not run yet**, because it needs your Supabase and Twilio accounts. Step 9 is that test.

---

## 0. Prerequisites
- **Node.js 22 LTS** (minimum 20.9). Check with `node -v`.
- Accounts: GitHub, Supabase, Vercel, Twilio.

## 1. Put the code on GitHub
1. On GitHub, click **New repository**. Name it `lus-academy` and make it **Private**. Do not add a README.
2. In this folder, run:
   ```bash
   git remote add origin https://github.com/<you>/lus-academy.git
   git push -u origin main
   ```

## 2. Create the Supabase project
1. On supabase.com, click **New project**. Region: **East US (Ohio)** or the region closest to Minneapolis that's offered. Save the database password in your password manager.
2. Upgrade to **Pro** before real employees use it. Free projects pause when idle.

## 3. Run the database migrations
**Option A: SQL Editor (simplest).** Open **SQL Editor → New query**. Paste each file from `supabase/migrations/` **in filename order** and click **Run** after each one:
`0100_foundation` → `0200_curriculum` → `0300_learning` → `0400_skills` → `0500_rls` → `0600_invitations_and_security` → `0700_storage` → `0800_progress`

**Option B: Supabase CLI.**
```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Check: **Table Editor** should list `organizations`, `courses`, `certifications`, and the other tables, each with a shield icon showing RLS is enabled. **Storage** should show a private `media` bucket.

## 4. Set up Twilio Verify (sends the SMS codes)
1. In the Twilio Console, upgrade from the trial. Trial accounts can only text numbers you've verified yourself.
2. Go to **Verify → Services → Create new**. Name it `LU's Academy` and turn on SMS.
3. Copy these three values:
   - **Account SID**
   - **Auth Token**
   - **Verify Service SID** (starts with `VA…`)

Twilio Verify handles US carrier registration (10DLC) for you, which is why it's recommended over a plain Twilio number. It charges per successful verification. Check current pricing on Twilio's site.

## 5. Configure Supabase Auth
In **Authentication → Sign In / Providers**:
- **Phone:** Enabled. SMS provider: **Twilio Verify**. Paste the 3 values from step 4.
- **Email:** Disabled. It isn't used.
- **Allow new users to sign up:** **OFF.** This is critical. New accounts are created only by our server after a valid invite.

In **Authentication → Rate Limits**, keep the SMS limits low (for example, 30 per hour). This protects you from SMS-pumping fraud.

## 6. Get your API keys
Go to **Project Settings → API Keys**:
- **Publishable key** (`sb_publishable_…`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- **Secret key** (`sb_secret_…`) → `SUPABASE_SECRET_KEY`. ⚠️ Server only. Never commit it or prefix it with `NEXT_PUBLIC_`.
- **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`

## 7. Run it locally
```bash
cp .env.example .env.local   # fill in the values from step 6
npm install
npm run dev                  # http://localhost:3000
```

## 8. Create LU's organization and the first owner
In **SQL Editor**, run this with real values. Use **your** phone number for the first owner so you can test:
```sql
select * from public.bootstrap_organization(
  'LU''s Sandwiches',               -- name (note the doubled apostrophe)
  'lus',                            -- short id
  'Viet Nguyen',                    -- first owner's name
  '+16125550123',                   -- first owner's mobile, E.164 format
  array['Nicollet', 'Northeast', 'University', 'Food Truck'],
  '{"primary":"#053C5B","accent":"#D6B63A","secondary":"#95453A"}'
);
```
It returns an `owner_invite_token`. Open `http://localhost:3000/invite/<token>` on your phone (or in your browser while testing locally), enter your number, then enter the code. You're now the owner.

Then go to **Invite** in the app, create an **Owner** invite for LU's actual owner, and have them scan the QR code.

## 9. Acceptance test (Phase 1)
Do this on a real phone after deploying (step 10):
- [ ] Owner signs in with a phone number and SMS code
- [ ] Owner invites a **manager** to Nicollet. The manager scans the QR code, joins, and lands on **Overview**.
- [ ] Manager invites an **employee**. Only Nicollet is offered, and only the Employee role.
- [ ] Employee joins in **Tiếng Việt**. Their screens appear in Vietnamese and they land on **Home**.
- [ ] Employee opens `/manage` and is sent back to `/learn`
- [ ] Opening an invite a second time says it's already used
- [ ] Opening someone else's QR code with a different phone number is refused
- [ ] Signing in with a number that was never invited fails with a friendly message
- [ ] **Me → language** switches instantly and persists after signing out and back in

## 10. Deploy to Vercel
1. In Vercel, click **Add New → Project** and import `lus-academy` from GitHub. The framework is detected as **Next.js**.
2. Add the environment variables for Production and Preview:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `NEXT_PUBLIC_SITE_URL` (for example `https://academy.lusandwiches.com`, or the `*.vercel.app` URL at first)
3. Click **Deploy**. After that, every push to `main` deploys to production, and every pull request gets a preview URL.
4. If you add a custom domain later, update `NEXT_PUBLIC_SITE_URL` and redeploy. QR codes use this URL.

## Running the tests
```bash
npm run typecheck   # TypeScript
npm test            # unit tests
npm run test:db     # database security tests (needs Postgres, see below)
```
`test:db` needs a throwaway PostgreSQL 15+ database that you can connect to as a superuser. Set `TEST_DATABASE_ADMIN_URL` (default `postgres://postgres@127.0.0.1:54329`). **Never point it at production.** The script drops and recreates the `academy_test` database.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| "Something went wrong" when texting a code | Missing `SUPABASE_SECRET_KEY`, or Twilio isn't configured. Check Vercel → Logs. |
| Code never arrives | Your Twilio account is still a trial, or the Verify service doesn't have SMS turned on. |
| "Couldn't sign in with that number" | That person hasn't accepted an invite yet. This is expected. |
| SQL error `permission denied for schema private` | A migration was skipped or run out of order. Rerun the files in order. |
