# Dr. Shady Sameh · Loyalty card website

A free loyalty card for the clinic. After 5 stamps the customer gets a free GIT service.

| Page | Who | What |
|---|---|---|
| `index.html` | Customers | How it works, how to register, register form |
| `card.html` | Customers | Their personal card with stamps and a QR code |
| `admin/` | Owner (password) | Dashboard, approve registrations, customer list, CSV export |
| `admin/scan.html` | Owner | Scan a card with the phone camera, approve, stamp, redeem |
| `admin/poster.html` | Owner | Printable poster with a QR code customers scan to register |

Everything is free: **GitHub Pages** hosts the website and **Supabase** stores the data. Neither needs a credit card.

Until you finish step 4 the site runs in **demo mode**: sample data is saved only in your browser, and the admin password is `demo`.

---

## 1. Create the database (Supabase, about 5 minutes)

1. Go to https://supabase.com, click **Start your project**, and sign in with GitHub.
2. Click **New project**. Name it `gitdoc-loyalty`, choose a strong database password (save it somewhere), pick the region **Central EU (Frankfurt)**, and click **Create**. Wait about a minute.
3. In the left menu, open **SQL Editor** → **New query**.
4. Open the file `supabase/setup.sql` from this folder, copy **all** of it, paste it into the editor, and click **Run**. You should see "Success. No rows returned".

## 2. Create the owner login

1. In the left menu, open **Authentication** → **Sign In / Providers** (on some versions it's under **Settings**).
2. Turn **off** "Allow new users to sign up". This means only you can log in to the admin.
3. Go to **Authentication** → **Users** → **Add user** → **Create new user**.
   - Email: the owner's email (for example `drshady@gmail.com`)
   - Password: the password you'll use to open the admin
   - Tick **Auto Confirm User**, then click **Create user**.
4. Go back to **SQL Editor** → **New query**, paste this with your email, and click **Run**:

   ```sql
   insert into public.app_admins (user_id)
   select id from auth.users where email = 'drshady@gmail.com'
   on conflict do nothing;
   ```

## 3. Copy the keys into the website

1. In Supabase, open **Project Settings** → **API** (or **Data API** / **API Keys**).
2. Copy the **Project URL** and the **anon public** key (also called the *publishable* key).
   ⚠️ Never use the `service_role` / secret key on the website.
3. Open `js/config.js` and fill in the three values:

   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   export const OWNER_EMAIL = 'drshady@gmail.com';
   ```

   The anon key is safe to publish: the database only lets visitors register and view their own card. Every owner action checks the owner login.

## 4. Publish on GitHub Pages

1. Go to https://github.com/new. Name the repo `loyalty` (or any name), keep it **Public**, and click **Create repository**.
2. Click **uploading an existing file**, drag **everything inside this folder** in (the `admin`, `css`, `img`, `js` and `supabase` folders and all the files), and click **Commit changes**.
3. In the repo, go to **Settings** → **Pages**. Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, and click **Save**.
4. Wait 1–2 minutes and refresh. GitHub shows the link:
   **`https://YOUR-USERNAME.github.io/loyalty/`**

| What | Link |
|---|---|
| Customers | `https://YOUR-USERNAME.github.io/loyalty/` |
| Owner dashboard | `https://YOUR-USERNAME.github.io/loyalty/admin/` |
| Scanner | `https://YOUR-USERNAME.github.io/loyalty/admin/scan.html` |

To change something later, edit the file on GitHub (pencil icon) and commit. The site updates within a minute or two.

## 5. Daily use

- **Poster:** open *Admin → Sign-up poster*, print it, and put it at reception.
- **New customer:** they scan the poster, register, and show you their card. Scan it and tap **Approve registration**. You can also approve from the dashboard.
- **Each visit:** open the scanner, scan their card, and tap **Add stamp**. If the same card was stamped in the last 12 hours, it asks you to confirm.
- **5 stamps:** give them the free service and tap **Redeem**. The card starts again at 0.
- **Lost card link:** find the customer in the dashboard and tap **Send card on WhatsApp**.
- On the reception phone, open the scanner and choose **Add to Home screen** so it works like an app.

## Notes

- The camera scanner needs the `https://` address (GitHub Pages provides it).
- Free Supabase projects pause after **7 days without any visits**. Normal daily use keeps it awake. If it ever pauses, log in to supabase.com and click **Restore project**; no data is lost.
- To change the reward text, goal or cooldown, edit the `settings` table in Supabase (*Table Editor → settings*).
- Customer data stays in your Supabase project. Export a backup any time with **Export CSV** on the dashboard.
