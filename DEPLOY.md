# Putting CLOCKIT online — Vercel (Hobby) + Neon + Google Drive

What runs where:

| Piece | Service | Cost |
|---|---|---|
| Website + API | Vercel, Hobby plan | Free |
| Database (all users, tasks, time, check-ins…) | Neon Postgres, Free plan | Free (0.5 GB) |
| Nightly backup (a JSON file every night, newest 30 kept) | Your Google Drive | Free |

Do the steps in order. About 30–45 minutes the first time.

> **Before you start — two Vercel Hobby rules**
> 1. Hobby **can't deploy from a private repository owned by a GitHub organization**, and `dsr-global-solutions/dsr-handbook` is one. Step 3 gives two ways around it.
> 2. Vercel's terms say Hobby is for **personal, non-commercial** use. Running it for a company's staff may need the Pro plan ($20/month), which also removes rule 1. Check with whoever owns the account.

---

## 1. Create the database (Neon)

1. Go to <https://neon.tech> and sign up (Continue with Google is easiest).
2. **Create project**:
   - Name: `clockit`
   - Postgres version: the default
   - Region: **AWS Asia Pacific (Singapore)**. It's closest to India, and the website is also set to run in Singapore (`vercel.json` → `sin1`).
3. On the project dashboard, click **Connect**:
   - Turn on **Connection pooling** (the host name will contain `-pooler`).
   - Copy the connection string. It looks like `postgresql://neondb_owner:xxxx@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.

   This is your **`DATABASE_URL`**. Keep it private: anyone with it can read the data.

You don't need to create any tables. CLOCKIT creates them on its first request.

## 2. Make two secrets

In a terminal, run this twice and keep both outputs:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

- The first output is **`AUTH_SECRET`**. It signs the login cookie.
- The second output is **`CRON_SECRET`**. It protects the nightly backup job.

## 3. Put the site on Vercel

Sign up at <https://vercel.com/signup> with **Continue with GitHub** and choose **Hobby**.

Then pick **one** of these two options.

### Option A — your own GitHub repository (recommended: deploys automatically on every push)

1. On GitHub, under your personal account, create a new **private** repository called `clockit`.
2. Push the CLOCKIT code to it. Run these from this folder (`time_tracker`):

   ```bash
   git init
   git add .
   git commit -m "CLOCKIT"
   git branch -M main
   git remote add origin https://github.com/<your-username>/clockit.git
   git push -u origin main
   ```

3. In Vercel, click **Add New → Project**, import `clockit`, and leave Framework as **Next.js**.

Vercel only builds commits made by you, the Hobby account owner. Keep pushing CLOCKIT updates here; the handbook copy is just for the team.

### Option B — upload from your computer with the Vercel CLI (no GitHub link)

From this folder (`time_tracker`):

```bash
npx vercel login
npx vercel link
npx vercel deploy --prod
```

`npx vercel link` asks a few setup questions; accept the defaults.

To publish later changes, run `npx vercel deploy --prod` again.

### Either way — add the environment variables

In Vercel, open **Project → Settings → Environment Variables** and add these for **Production**:

| Name | Value |
|---|---|
| `DATABASE_URL` | the Neon pooled connection string from step 1 |
| `AUTH_SECRET` | secret #1 from step 2 |
| `CRON_SECRET` | secret #2 from step 2 |
| `ADMIN_USERNAME` | optional: the first admin's username (default `admin`) |
| `ADMIN_EMAIL` | optional: the first admin's email |
| `ADMIN_NAME` | that admin's full name |
| `APP_TIMEZONE` | `Asia/Kolkata` |

Then open **Deployments → ⋯ on the latest one → Redeploy**. Environment variables only take effect on a new deployment.

Your site is at `https://<project-name>.vercel.app`. You can rename the project in Settings to get a nicer address.

## 4. First sign-in

1. Open the site and choose **Admin**.
2. Sign in with username **`admin`** (or your `ADMIN_USERNAME`) and the default password **`DSR@2026`**.
3. Change your password right away: profile menu (top right) → **Change password**.
4. Go to **Admin → Users → Add user** for each person:
   - Add managers first. Each new manager automatically gets their own team.
   - Then add members and pick their manager's team.
   - Give each person a **username**; that's what they sign in with. Email is optional.
   - Everyone starts on `DSR@2026` and changes it after their first sign-in.
5. Optionally, add your projects under **Admin → Projects**. A "General" project already exists.

## 5. Nightly backups to Google Drive

### 5a. Create Google sign-in keys (one time)

1. Go to <https://console.cloud.google.com> and sign in with the Google account whose Drive should hold the backups.
2. Create the project and turn on the Drive API:
   - Top bar → project picker → **New project** → name it `CLOCKIT` → **Create**, then select it.
   - **APIs & Services → Library** → search for **Google Drive API** → **Enable**.
3. Set up the consent screen. Go to **APIs & Services → OAuth consent screen** (shown as "Google Auth Platform" on newer consoles):
   - App name `CLOCKIT`; use your email as the support and contact email.
   - Audience: **External**.
   - Under **Data access / Scopes**, add `.../auth/drive.file`. CLOCKIT can then only see files it created itself, not the rest of your Drive.
   - Under **Audience**, click **Publish app** so the status is **In production**.

     **Don't skip this.** While the app is in "Testing", Google expires the connection after 7 days and backups stop. You don't need Google's verification for this scope.
4. Create the keys. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URIs: `https://<your-site>.vercel.app/api/google/callback`. For local testing, also add `http://localhost:3000/api/google/callback`.
   - Click **Create**, then copy the **Client ID** and **Client secret**.

### 5b. Give the keys to Vercel

Add these environment variables, then **Redeploy**:

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | the Client ID |
| `GOOGLE_CLIENT_SECRET` | the Client secret |
| `APP_URL` | `https://<your-site>.vercel.app` (no slash at the end) |

### 5c. Connect and test

1. In CLOCKIT, go to **Admin → Settings → Google Drive backups → Connect Google Drive**.
2. Google warns "Google hasn't verified this app", because it's your own app. Click **Advanced → Go to CLOCKIT** and allow access.
3. Click **Back up now**. A **CLOCKIT backups** folder appears in that Google Drive with a file like `clockit-backup-2026-10-28_14-05.json`.

After that, Vercel Cron runs the backup every night at about **2:00 AM IST**. On Hobby, Vercel may run it up to an hour late.

The settings card shows the last backup and any error. Backups contain everything except passwords.

---

## Running it on your computer

```bash
npm install
npm run dev
```

- With no `DATABASE_URL`, local runs use a built-in database stored in `.data/`. Delete that folder to start fresh.
- The local admin is username `admin` / `DSR@2026`, unless you set `ADMIN_USERNAME` in a `.env.local` file (see `.env.example`).
- To try it with the sample people and a year of demo data, put `SEED_DEMO=1` in `.env.local` and delete `.data/` first.

## Good to know

- **Neon Free sleeps** after 5 minutes without use. The first click after that takes about a second longer.
- **Free limits:**
  - Neon: 0.5 GB of storage, which is years of time entries for a small team.
  - Vercel Hobby: 100 GB of traffic a month and one cron job a day.
- **Changing the admin later:** `ADMIN_USERNAME` / `ADMIN_EMAIL` are only used when the database is empty. After that, manage people (and usernames) in **Admin → Users**.
- **Forgotten password:** an admin opens **Admin → Users → Reset to default**. That signs the person out everywhere, and they sign in again with `DSR@2026`.
