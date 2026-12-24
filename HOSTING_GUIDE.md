# Free Hosting Guide for PixelFit ($0 / month)

Because **PixelFit** is a pure static website (plain HTML, CSS, JavaScript, and SVG — no backend, no database, no build step), you can host it **100% free forever** with free HTTPS/SSL and fast global delivery.

---

## Which Free Host Should You Pick?

| Host | Best For | Custom Domain | HTTPS | Bandwidth / Limits |
| :--- | :--- | :---: | :---: | :--- |
| **Cloudflare Pages** *(Recommended)* | Fastest global CDN + unlimited bandwidth | Free | Free | Unlimited bandwidth, 500 builds/mo |
| **Netlify Drop** | Fastest setup (no Git needed — just drag & drop!) | Free | Free | 100 GB/month |
| **GitHub Pages** | Simple & built straight into GitHub | Free | Free | 100 GB/month soft limit |
| **Vercel** | Clean dashboard & instant previews | Free | Free | 100 GB/month |

---

## Option 1: Netlify Drop (Fastest — Live in 60 Seconds, No Git Needed)

1. Open [https://app.netlify.com/drop](https://app.netlify.com/drop) in your browser.
2. Create a free account (or sign in with Google/GitHub).
3. Drag your entire **`pixelfit`** folder (`C:\Users\user\Documents\Asad\pixelfit`) directly onto the upload box on the page.
4. Wait ~10 seconds — Netlify gives you a live HTTPS URL like `https://your-random-name.netlify.app`.
5. *(Optional)* Go to **Site configuration → Change site name** to rename it to something clean like `https://pixelfit-tools.netlify.app`.

**To update later:** Go to your site → **Deploys** tab → drag your updated `pixelfit` folder onto the drop area.

---

## Option 2: Cloudflare Pages (Recommended for Long-Term Free Hosting)

Best choice if you expect lots of visitors, because Cloudflare Pages includes **unlimited bandwidth** on the free plan.

### Step A — Upload Your Folder to GitHub
1. Create a free account at [https://github.com](https://github.com).
2. Click **+** (top right) → **New repository**.
3. Name it `pixelfit`, set it to **Public** (or Private), and click **Create repository**.
4. Click **uploading an existing file**.
5. Drag **everything inside** `C:\Users\user\Documents\Asad\pixelfit\` (so `index.html`, `config.js`, `assets/`, and `resize/` are at the top level — not wrapped inside an extra outer folder).
6. Click **Commit changes**.

### Step B — Deploy on Cloudflare Pages
1. Go to [https://dash.cloudflare.com](https://dash.cloudflare.com) and sign up free (no credit card needed).
2. In the left sidebar, click **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Choose **GitHub**, authorize Cloudflare, and select your `pixelfit` repository.
4. Use these exact build settings:
   - **Project name:** `pixelfit` (gives you `https://pixelfit.pages.dev`)
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(leave empty)*
   - **Build output directory:** `/` *(leave empty or `/`)*
5. Click **Save and Deploy**.
6. In ~20 seconds your site is live at `https://pixelfit.pages.dev` (or a free subdomain variant if taken)!

**To update later:** Edit or upload the updated file(s) in GitHub and commit — Cloudflare Pages automatically redeploys in seconds.

---

## Option 3: GitHub Pages (Zero Extra Accounts)

1. Follow **Step A** above to put your `pixelfit` files in a **Public** GitHub repository named `pixelfit`.
2. In your repository on GitHub, click **Settings** → **Pages** (in the left sidebar).
3. Under **Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main`
   - **Folder:** `/ (root)`
4. Click **Save**.
5. Wait 1–2 minutes and refresh the page — GitHub displays your live link:
   `https://<your-username>.github.io/pixelfit/`

*(Because all links in PixelFit are relative, it works cleanly under `/pixelfit/` without any path edits.)*

---

## Option 4: Vercel

1. Push your `pixelfit` folder contents to GitHub (same as Step A above).
2. Go to [https://vercel.com](https://vercel.com) and sign in with GitHub.
3. Click **Add New → Project** → import your `pixelfit` repository.
4. Leave **Framework Preset** as `Other` and leave **Build Command** and **Output Directory** empty.
5. Click **Deploy** — live at `https://pixelfit.vercel.app` (or variant).

---

## Optional: Connecting Your Own Custom Domain

If you buy a domain later (e.g., `pixelfit.app` or `pixelfit.com`):
- **Cloudflare Pages / Netlify / Vercel / GitHub Pages** all let you connect a custom domain **for free** with automatic HTTPS certificates.
- In the host's **Domains** / **Custom domains** tab, enter your domain and copy the shown `CNAME` record into your domain registrar's DNS settings.

---

## Quick Checklist Before Going Live

1. Open `config.js` and review:
   - `PRO_ENABLED: false` — keeps all features free.
   - `DONATE_URL: ""` — paste a Buy Me a Coffee / Ko-fi link if you want the footer button to show.
   - `ANALYTICS_ID: ""` — leave empty for zero tracking, or add a privacy-friendly Plausible domain later.
2. Make sure `index.html`, `config.js`, `assets/`, and `resize/` are at the **root** of the uploaded folder/repo.
3. Test your live URL on both desktop and phone:
   - Upload a photo using **Choose files** and drag-and-drop.
   - Switch presets, convert a PNG to JPG, and test a 2+ file **Download all (ZIP)**.
   - Confirm everything works with zero uploads (check browser DevTools → Network tab).

---

## Running Locally Without Hosting

You can now run PixelFit locally in **either** way:
- **Double-click** `index.html` directly (works offline via `file://`!).
- **Or run a local static server:**
  ```bash
  cd C:\Users\user\Documents\Asad\pixelfit
  npx serve
  ```
