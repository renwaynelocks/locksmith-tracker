# Locksmith Tracker: setup guide (iPad only, no computer needed)

You need two free accounts:
- **GitHub** puts the app on the web at your own address.
- **Supabase** stores your data so your iPhone and iPad match, and handles login.

Everything below is done in **Safari** on your iPad. It takes about 20 minutes, one time only.

---

## Part A: GitHub (about 5 minutes)

1. Go to **github.com** and tap **Sign up**. Make a free account and confirm your email.
2. Tap the **+** at the top right, then **New repository**.
3. Fill it in:
   - **Repository name:** `locksmith-tracker`
   - Choose **Public**. Free web hosting needs this. Only the app's code is public, never your numbers.
   - Tick **Add a README file**.
4. Tap **Create repository**.
5. Back in the Claude chat, tell Claude: *"Repo created: YOUR-GITHUB-NAME/locksmith-tracker"*.
   If Claude asks you to connect GitHub or install the Claude app on GitHub, say yes and pick that repository.

## Part B: Supabase (about 10 minutes)

1. Go to **supabase.com**, tap **Start your project**, then **Continue with GitHub**.
2. Tap **New project**:
   - **Name:** `locksmith`
   - **Database password:** tap **Generate a password**. You won't need it again, but let Safari save it.
   - **Region:** the one closest to you, e.g. *East US*.
   - Tap **Create new project** and wait about 2 minutes while it builds.
3. **Create the database table:**
   - In the left menu, tap **SQL Editor**. On a narrow screen, tap the ☰ menu first.
   - Paste in the whole setup script from `supabase-setup.sql`. Claude gives it to you in the chat, or open the file on GitHub and tap the **Copy raw file** button.
   - Tap **Run**. You should see **"Success. No rows returned."**
4. **Create your login:**
   - Left menu: **Authentication**, then **Users**, then **Add user**, then **Create new user**.
   - Enter your email and a password you'll remember. Leave **Auto Confirm User** ticked. Tap **Create user**.
5. **Lock it so nobody else can sign up:**
   - Left menu: **Authentication**, then **Sign In / Providers**. On some screens it's under *Configuration*.
   - Turn **off** "Allow new users to sign up", then tap **Save**.
6. **Copy two values for Claude:**
   - Tap the **Connect** button at the top of the project. Or open **Project Settings** (gear icon), then **Data API** and **API Keys**.
   - Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
   - Copy the **Publishable key** (starts with `sb_publishable_`). The **anon public** key under *Legacy API keys* also works.
   - Paste both into the Claude chat. They're safe to share. They only identify your project; your data is protected by your login.

Claude will then upload the app with these settings.

## Part C: Turn on the website (about 2 minutes)

1. On github.com, open your **locksmith-tracker** repository.
2. Tap **Settings**. On a narrow screen it may be under the **⋯** menu.
3. In the left menu, tap **Pages**.
4. Under **Build and deployment**, set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**. Tap **Save**.
5. Wait 1–2 minutes and refresh the page. It will say **"Your site is live at https://YOUR-NAME.github.io/locksmith-tracker/"**.

## Part D: Install on your iPad and iPhone

On **each** device:

1. Open your site address in **Safari**.
2. Tap the **Share** button (square with an arrow pointing up).
3. Scroll down and tap **Add to Home Screen**. If you see **Open as Web App**, leave it on. Tap **Add**.
4. Open **Locksmith** from your home screen and sign in with the email and password from Part B, step 4.

That's it. Both devices now show the same data.

---

## Good to know

- **No signal?** Keep logging. Entries save on the phone instantly. The top-right corner shows "Offline · 2 waiting", and they upload by themselves once you're back online.
- **Updates:** when Claude improves the app, open it and tap **"App update ready — tap to refresh"**.
- **Supabase free plan pauses a project after about a week with no activity.** Daily use keeps it awake. If it ever pauses (say, after a vacation), sign in at supabase.com and tap **Restore project**. Anything you logged in the meantime is still on your phone and uploads afterwards.
- **Backup:** Settings, then **Back up now**, then **Save to Files**. To restore: Settings, then **Restore from a backup file**.
- **Mileage rate:** set to $0.76/mile (the IRS rate from July 1, 2026). Change it in Settings each January.
- **Signing in on a new phone:** just install the app (Part D) and sign in. All your data comes down from the cloud.
