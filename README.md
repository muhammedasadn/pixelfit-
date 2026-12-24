# PixelFit

**PixelFit** is a fast, light-only, privacy-first static toolbox of browser file utilities. Every file is processed locally using HTML5 Canvas and vanilla ES modules — **nothing is ever uploaded to a server**.

The first live tool is the **Photo & Signature Resizer**, built for passport photos, signatures, ID uploads, and batch image compression with exact pixel dimensions and max KB/MB limits.

## Highlights

- **Clean light interface** — warm dot-grid canvas, crisp bold borders, hard-offset shadows, custom flat-vector SVG illustrations, and zero dark mode bloat.
- **Highly optimized** — zero external font downloads (instant paint, works offline), zero heavy blur layers, single reusable canvas per resize pass, `DocumentFragment` batched rendering, `ImageBitmap.close()`, and strict object URL cleanup.
- **100% private client-side processing** — supports JPG, PNG, and WebP with EXIF orientation correction (`createImageBitmap` with `imageOrientation: "from-image"`).
- **One-click presets** — Passport Photo, Signature, Photo 3.5 × 4.5 cm, Aadhaar/ID Upload, and Custom.
- **Smart size targeting** — binary-searches JPEG/WebP quality (`0.1`–`0.95`) and steps down dimensions gently if the lowest quality still exceeds the limit.
- **Before / After slider & bulk ZIP export** (powered by JSZip CDN with `defer`).

## Folder Structure

```text
pixelfit/
├── index.html                  # Home page: hero + illustration + tabbed card
├── resize/
│   ├── index.html              # Photo & Signature Resizer tool page
│   └── app.js                  # Optimized resize, compression & ZIP logic
├── assets/
│   ├── css/style.css           # Light-only design system
│   ├── js/common.js            # Toast, native <dialog> modals, config hooks
│   └── img/
│       ├── logo.svg            # Brand logo mark
│       ├── favicon.svg         # Tab icon
│       └── hero-illustration.svg # Custom flat-vector hero illustration
├── config.js                   # Feature flags & monetization placeholders
└── README.md
```

## Run Locally

Because PixelFit uses ES modules, open it with any static server:

```bash
cd pixelfit
npx serve
```

Or with Python:

```bash
cd pixelfit
python -m http.server 8000
```

## Add a New Preset

Edit the `PRESETS` array at the top of `resize/app.js`:

```js
const PRESETS = [
  { id: 'passport',  label: 'Passport Photo',     width: 200, height: 230, maxKB: 50,  fit: 'cover' },
  { id: 'thumbprint', label: 'Thumbprint',        width: 240, height: 240, maxKB: 40,  fit: 'contain' },
  { id: 'custom',    label: 'Custom',             width: null, height: null, maxKB: null, fit: null }
];
```

## Add a New Tool Page

1. Create `pixelfit/<tool-name>/index.html` and `app.js`.
2. Reuse `../assets/css/style.css`, `../assets/img/logo.svg`, `../assets/img/favicon.svg`, and `../assets/js/common.js`.
3. Turn the matching "Coming soon" card inside the **All Tools** tab of `index.html` into a live `<a href="./<tool-name>/index.html">` link.

## Configuration (`config.js`)

```js
export const CONFIG = {
  PRO_ENABLED: false,      // true locks > FREE_BATCH_LIMIT & ZIP behind Pro modal
  FREE_BATCH_LIMIT: 5,     // max images in free mode when PRO_ENABLED is true
  ANALYTICS_ID: "",        // optional Plausible domain (loads nothing when empty)
  DONATE_URL: "",          // optional footer support link
  SITE_NAME: "PixelFit"
};
```

## Deploy for Free

- **Cloudflare Pages**: Connect your repo, leave Framework/Build command empty, set Output directory to `pixelfit` (or `/` if `pixelfit` is the repo root), and deploy.
- **GitHub Pages**: Push to GitHub → **Settings** → **Pages** → Deploy from branch `main` / `/ (root)`.
