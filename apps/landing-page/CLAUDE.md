# Coinroot website (`apps/landing-page`)

The landing page for the Coinroot app: what it does, why, privacy, and where to download the Android APK (from the GitHub Releases that `bun run release` publishes). Part of the Coinroot monorepo (see the root `CLAUDE.md`). Product facts come from `apps/mobile/CLAUDE.md`; don't promise features the app doesn't have.

## Stack

- **Astro** (static output, `dist/`), TypeScript strict, `astro check` for typecheck. No UI framework, so no React (keeps the repo on one React version).
- **Scripts:** `dev`, `build`, `preview`, `typecheck`. No `lint` or `test` on purpose: the page has almost no JavaScript (one reveal-on-scroll script) and `astro check` already catches type and template errors. Add ESLint (`eslint-plugin-astro`) and tests if the site gains real logic.
- **Plain CSS**: global tokens and base styles in `src/styles/global.css`, everything else in each file's scoped `<style>`. No Tailwind (the app pins Tailwind v3 for NativeWind; don't add a second version).
- **Fonts**: Poppins (400 / 500 / 600) served from `public/fonts` (copied from `apps/mobile/assets/fonts`, OFL licence alongside). No Google Fonts or other third-party requests: the page promises no trackers.
- Icons are inline SVGs in `src/components/icon.component.astro` (lucide style). Brand marks (the real GitHub and Android logos, from simple-icons, CC0) are in `src/components/brand-icon.component.astro`, filled with `currentColor`: white on the glass GitHub button, Android green `#3DDC84` on the white "Get it for Android" button. The Android robot needs the CC BY 3.0 credit line in the footer (`.credit`); keep it while the mark is used. Images in `public/` (logo, favicon, touch icon from the app's icon, and `og-image.png`, the 1200 × 630 social preview card).

## Layout

| Path | What |
|---|---|
| `src/pages/index.astro` | The page: hero, the idea (transfers vs spending), see it in action (four real screenshots), how it works, features, made for Bangladesh, privacy, download, FAQ, footer |
| `src/pages/privacy.astro` | The privacy policy (`/privacy`, the Google sign-in consent screen's privacy link): what stays on the phone, what Supabase stores when signed in (incl. Google's name / email / picture), update requests (Expo, GitHub), the site (Vercel logs, no cookies), choices and contact (GitHub issues). Keep it true to `apps/mobile/CLAUDE.md` and bump its `updated` date on every change. Linked from the home page's Privacy section and footer |
| `src/utils/latest-release.util.ts` | The download: `APK_URL` (`…/releases/latest/download/coinroot.apk`), `getLatestRelease()` (version, date and size of the latest GitHub Release, read at build time) and `apkQrSvg()` (the QR code, drawn at build time with `qrcode`), and `REPO_URL` (the repository, for the nav's GitHub button and the star request) |
| `src/layouts/base.layout.astro` | `<head>` (meta, social preview, fonts) and the reveal-on-scroll script |
| `src/components/money-tree.component.astro` | The hero's animated SVG money tree (salary → accounts → spending) |
| `src/components/app-screen.component.astro` | A real app screenshot in a phone frame: `screen` (transactions, accounts, money-tree, summary) and `theme` (light / dark) pick `.github/screenshots/<theme>-<screen>.png`, the README's images (one source for both; retake them as described in the root `CLAUDE.md`). Astro resizes them to WebP (270 and 540 px) at build time. Used by "See it in action" (four phones, mixed themes; a swipeable row below 720 px) and Made for Bangladesh (light and dark Accounts side by side, `.phone-pair`, overlapping only at the edge so both screens read) |
| `src/components/icon.component.astro` | Inline icon set |
| `src/components/brand-icon.component.astro` | The GitHub and Android brand marks (filled, `currentColor`) |

File names are kebab-case with a suffix (`*.component.astro`, `*.layout.astro`), like the app.

## Rules

- Same brand as the app: navy `#1E2A5E` → purple `#6C4CF1` gradient, sky `#38BDF8` accent, money colours only for meaning (green income, rose expense, blue transfer). Colours are CSS variables in `global.css`, redefined for dark mode under `prefers-color-scheme: dark`.
- No real bank, wallet or institution names and no real amounts; use the app's generic account names ("Bank Account", "Cash", "Mobile Wallet", "Savings"). Say "savings", never "DPS", in any text people read.
- Amounts use the taka sign and lakh grouping (`৳2,45,300`).
- Motion respects `prefers-reduced-motion`; content stays visible without JavaScript (`[data-reveal]` only hides when the `js` class is set).
- Works from 320 px wide with no horizontal scroll.
- **Download section:** the button always links to `APK_URL`, which GitHub redirects to the newest release's `coinroot.apk`, so a new release needs no site change. The version / date / size line comes from `getLatestRelease()` at build time (the page makes no request to GitHub), so rebuild the site after a release to update it. Without a release (404: none yet, or the repo isn't public; it is public since 26 Nov 2026, and must stay so for the download and the app's update check) the section shows "Coming soon"; if GitHub can't be reached it still shows the button, without the details. The QR code (to the APK) is hidden below 520 px, where the button is the way in. With a release it also has two trust points under the version line (`.trust`: open source with a link to the code, and no access to SMS, contacts, location, camera or microphone; true of the APK's permissions, so re-check with `aapt2 dump permissions` if the app adds one), and lists the three install steps (download, allow installs from the browser once, Install) and says how updates arrive (OTA fixes by themselves, the app's "new version" banner for APKs; see **App updates** in `apps/mobile/CLAUDE.md`). Below the download, a divider and one quiet line asking for a GitHub star (`.star-note`, "it helps others find it"); keep it a single line of text, never a popup or banner, and don't show the star count anywhere on the site. Releases repo: `RELEASES_REPO` (the app has its own copy in `release.constants.ts`; change both). Later, once the site is hosted: point the QR code at an `/install` page that starts the download and shows the steps with screenshots.
- **Nav:** the links, then a GitHub button (`REPO_URL`, opens the repository in a new tab; frosted glass tinted with the header's purple, white mark) and "Get the app" (solid brand purple, lit from the top, purple glow); both 44 px tall (touch size). The hero has no badge above the headline; under its buttons, the checks (Free, Works offline, No ads, Open source) end with a "Star on GitHub" link (`.fact-star`, filled yellow star, opens the repository). Below 720 px the links hide and the GitHub button is just its icon (a 44 px glass circle); below 360 px the brand shows only the logo, so both buttons fit on one line at 320 px.
- Hosted on Vercel at https://coinroot.vercel.app (also the repository's website link). `site` in `astro.config.mjs` is that address, so `base.layout.astro` adds the canonical link, `og:url` and `og:image` (absolute URLs, which link previews need). Change it if the site moves to its own domain.
