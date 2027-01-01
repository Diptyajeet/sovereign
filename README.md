<div align="center">
  <img src="public/icon.svg" width="104" alt="Sovereign logo: a gold throne on three steps">
  <h1>Sovereign</h1>
  <p><strong>A daily fitness app for the web and Android, set in white marble and gold.</strong></p>
  <p>Walk, train, drink, eat and sleep toward goals you set yourself. Each goal is a step up to the throne, and its gold edge fills as you go.</p>
  <p>
    <a href="https://github.com/Diptyajeet/sovereign/releases/latest"><img src="https://img.shields.io/github/v/release/Diptyajeet/sovereign?label=release&color=c9962b" alt="Latest release"></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/Diptyajeet/sovereign?color=c9962b" alt="MIT License"></a>
    <img src="https://img.shields.io/badge/platform-web%20%7C%20Android%208%2B-23262d" alt="Platforms: web, and Android 8 or newer">
  </p>
  <p><strong><a href="https://sovereign-fitness.vercel.app">Open the web app</a></strong> · <strong><a href="https://github.com/Diptyajeet/sovereign/releases/latest">Download for Android</a></strong> · <a href="CHANGELOG.md">What is new</a></p>
</div>

<p align="center">
  <img src="docs/screenshots/web-today.png" width="800" alt="The web app's Today page: a marble and gold throne above four goal steps">
</p>
<p align="center">
  <img src="docs/screenshots/android-today.png" width="195" alt="Android: today's goals">
  <img src="docs/screenshots/android-workouts.png" width="195" alt="Android: guided workouts">
  <img src="docs/screenshots/android-food.png" width="195" alt="Android: food diary">
  <img src="docs/screenshots/android-progress.png" width="195" alt="Android: progress and streak">
</p>

<p align="center">
  <img src="docs/screenshots/web-progress.png" width="800" alt="The web app's Progress page: streak, last week's summary, steps, calories, training and sleep">
</p>

<p align="center"><sub>Screenshots use sample data.</sub></p>

## Contents

- [Live site](#live-site)
- [Features](#features)
- [Two apps, one design](#two-apps-one-design)
- [Install on Android](#install-on-android)
- [Run the web app](#run-the-web-app)
- [Deploy your own](#deploy-your-own)
- [Sign-in options](#sign-in-options)
- [Photo calorie estimates](#photo-calorie-estimates)
- [How things are counted](#how-things-are-counted)
- [How it is built](#how-it-is-built)
- [Development](#development)
- [Privacy and security](#privacy-and-security)
- [Known limits](#known-limits)
- [Licence and credits](#licence-and-credits)

## Live site

**https://sovereign-fitness.vercel.app**

Create an account with an email address or Google, and your diary is there on any device you sign in from. You can add a passkey in Settings to sign in with your fingerprint, face or device PIN. The site runs on Vercel, with its data in a Turso database in Mumbai.

Before you sign up:

- You stay signed in on the same browser for 30 days after your last visit.
- Photo calorie estimates and two-step login are not switched on yet on the live site.
- You can export your data, or delete your account and its records, at any time in Settings.

## Features

### Every day

- **Goals** for steps, workouts, water and calories, with your own training days
- **Steps** counted automatically on Android, also while the app is closed. Health Connect can be the source instead.
- **Sleep log** with your hours and how you felt
- **Streaks, charts, badges** and a summary that compares your last seven days with the seven before

### Training

- **Guided workouts:** 13 exercises and 3 routines with animated figures, sets, timers and rests
- **Your own routines** with sets, reps and weights, and a weekly plan
- **Personal records** and a progress chart for each exercise

### Food

- **Food diary** with 174 built-in foods, including Indian and Bengali dishes in portions such as 1 roti or 1 katori
- **Saved meals** and your own entries, with protein, carbs and fat
- **Meal plans** for a day or a week that fit your calories, protein, food type and allergies, with swaps and a shopping list. Built from plain rules, not AI.
- **Calorie target check** that compares your target with your real weight trend and suggests small steps. You decide.
- **Photo calorie estimates** with Gemini or Claude (optional). You check and edit every result before saving.

### Only on Android

- **Reminders** for water, meals and workouts
- **Home screen widget** with today's steps, water and calories
- **App lock** with your fingerprint, face or phone PIN
- **Encrypted diary**, and backups you can protect with a password
- **Optional sync** with your website account

The leaderboard is a "coming soon" page. No ranking or sharing exists yet.

## Two apps, one design

| | Web app | Android app |
| --- | --- | --- |
| Location | repository root | [`android-app/`](android-app/) |
| Account | email and password, passkey, Google or Apple | none needed; optional for sync |
| Data | Turso database on the live site, or a SQLite file on your own computer | one encrypted file on the phone, plus a copy in your account if you turn on sync |
| Steps | typed in, or estimated by a walk timer | counted by the phone, read from Health Connect, or typed in |
| Works offline | needs its server | yes, except photo estimates. Sync catches up later. |
| Photo estimates | through the server | through your account on the website |

### Sync between them

Sync is optional and off until you turn it on in the Android app's Settings. The phone keeps its full diary and works offline either way.

- **You decide first.** The app explains that your health data will be stored online, shows how many entries each side has and what joining them will do, and offers a backup. Nothing is uploaded before you agree.
- **Edits:** if the same thing was changed in two places, the latest change wins, using the server's time.
- **Deletions** are remembered, so an entry you delete does not come back from another device.
- **Steps:** each phone's counted steps are stored separately. A day uses the highest count, never the sum, because two phones may have counted the same walk. Typed steps are added to it.
- **Water** is one number per day. If two devices change it while offline, the later number is kept.
- **Stopping** leaves the diary on the phone and in the account.

## Install on Android

Needs Android 8 or newer.

1. On your phone, open the [latest release](https://github.com/Diptyajeet/sovereign/releases/latest) and download `Sovereign.apk`.
2. Open the file and allow the install when Android asks. The app is not in the Play Store, so this is expected.
3. Follow the [installation guide](android-app/INSTALL.md) for step counting, reminders and the widget.

**Coming from version 1.0.0?** Android cannot update it directly, because it was signed with a test key. [Save a backup and reinstall once](android-app/INSTALL.md#move-from-version-100). Later updates install normally.

## Run the web app

To use Sovereign without installing anything, open the [live site](#live-site). To run your own copy:

Needs [Node.js](https://nodejs.org) 22.13 or newer.

```bash
git clone https://github.com/Diptyajeet/sovereign.git
cd sovereign
npm install
npm start
```

Open http://localhost:4600 and create an account. It exists only in your own database, `data/sovereign.db`. To back up, stop the app and copy the `data` folder.

### Settings

All settings are optional. Copy `.env.example` to `.env` to change them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Turns on photo calorie estimates with Google Gemini |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Another Gemini model, if you want one |
| `ANTHROPIC_API_KEY` | none | Turns on photo calorie estimates with Claude, if there is no Gemini key |
| `PORT` | `4600` | Port the server listens on |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to allow other devices on your network |
| `COOKIE_SECURE` | off | Set to `1` when serving over HTTPS. Always on when hosted on Vercel. |
| `APP_URL` | `http://localhost:4600` | Public address of the site. Needed for passkeys, Google, Apple and reset links anywhere but localhost. |
| `TWO_STEP_KEY` | none | Turns on two-step login. 32 random bytes as 64 hex characters; `.env.example` has a command that makes one. Keep a copy. |
| `PHOTO_DAILY_PER_USER` | `10` | Photo estimates one person can make in a day. `0` switches them off. |
| `PHOTO_DAILY_SITE`, `PHOTO_MONTHLY_SITE` | `50`, `500` | Photo estimates the whole site can make in a day and a month |
| `PHOTOS` | on | Set to `off` to stop all photo estimates at once |
| `SYNC` | on | Set to `off` to pause sync with the Android app. Phones keep everything and catch up later. |
| `SIGNUPS` | on | Set to `off` to pause new accounts. Existing ones still work. |
| `DB_FILE` | `data/sovereign.db` | Location of the database |

### Open it from another device

Set `HOST=0.0.0.0`, restart, and open `http://<your computer's IP address>:4600` on the same Wi-Fi. Only do this on a network you trust, because the connection is not encrypted.

## Deploy your own

The repository is set up for [Vercel](https://vercel.com) with a [Turso](https://vercel.com/marketplace/tursocloud) database. Both have a free plan. Using the [Vercel CLI](https://vercel.com/docs/cli), from the project folder:

```bash
vercel link
vercel integration add tursocloud --meta region=bom1 --billing-plan starter -e production
vercel deploy --prod
```

The second command creates the database and adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to the project. The tables are created on the first request. The server runs in Mumbai (`bom1`); to move it, change `regions` in `vercel.json` and choose a database region close to it.

To host it elsewhere, run `npm start` behind HTTPS with `COOKIE_SECURE=1`, on a machine that keeps its disk between restarts.

## Sign-in options

Email with a password works without any setup. Passkeys need only `APP_URL`. The other options stay hidden until their settings exist, so visitors never see a button that fails.

| Option | Settings | Where they come from |
| --- | --- | --- |
| Password reset and email confirmation | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | a Gmail account with 2-Step Verification and an [app password](https://myaccount.google.com/apppasswords) |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | a "Web application" OAuth client in the [Google Cloud console](https://console.cloud.google.com/auth/clients) |
| Apple | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | a Services ID and a Sign in with Apple key, which need a paid [Apple Developer](https://developer.apple.com/account) membership |

Register these return addresses, using your own `APP_URL`:

```text
<APP_URL>/api/auth/google/callback
<APP_URL>/api/auth/apple/callback
```

On Vercel, add each setting with `vercel env add <NAME> production`, then deploy again. Apple does not accept `localhost`. Passkeys belong to one domain, so they stop working if the site's address changes.

If someone uses Google or Apple with an email that already has an account, the two are joined only when that person has proved they own the address, for example by resetting the password. Otherwise they sign in with the password first and connect it in Settings.

## Photo calorie estimates

Everything else works without this, and it is switched off on the live site until a key is added. Choose one AI service. If both keys are set, Gemini is used.

| | Google Gemini | Anthropic Claude |
|---|---|---|
| Model | `gemini-3.5-flash-lite` | `claude-opus-5-6` |
| Create a key at | https://aistudio.google.com/apikey | https://platform.claude.com |
| Setting in `.env` | `GEMINI_API_KEY` | `ANTHROPIC_API_KEY` |
| Cost | Lower. There is also a free tier for your own tests. | Higher |

Add the key to `.env`, then restart with `npm start`.

**Use Gemini's paid tier for a public website.** On the free tier, Google may use the photos to improve its products and people may review them. Google also [requires the paid tier](https://ai.google.dev/gemini-api/terms) if people in the European Economic Area, Switzerland or the UK can use your site.

Each person needs a confirmed email address, and the limits in [Settings](#settings) cap what photos can cost. Days and months follow UTC. Also set a spending limit with the AI service.

The key stays on the server. Photos are shrunk on your device, sent to the AI service for the estimate, and not saved by Sovereign. The app names the service before you choose a photo.

- **Gemini:** Sovereign asks Google not to store the request. Google may still keep some data for a limited time to detect abuse.
- **Claude:** this model requires 30-day data retention on Anthropic's side. If it declines a photo, the request falls back to another Claude model.

To use photo estimates in the Android app, see the last section of the [installation guide](android-app/INSTALL.md#photo-calorie-estimates-optional).

## How things are counted

- **Food goal:** met between 80% and 110% of your calorie target.
- **Streak:** counts days when both the walking and workout goals are met. Rest days need only the walk. An unfinished today never breaks a streak.
- **Changed goals:** apply from today. Past days keep the goals they had.
- **Calories burned:** use MET values rounded from the 2024 Compendium of Physical Activities.
- **Suggested calories:** use the Mifflin-St Jeor formula, your activity level and your aim. The later check compares your entries with your weight trend and counts 7,700 kcal for each kilogram. Exercise is never added to the target, because the activity level and steps would then be counted twice.
- **Food values:** Indian dishes come from the [Indian Nutrient Databank](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-) (Vijayakumar et al., 2024), and [`shared/foods.js`](shared/foods.js) names the recipe for each. Other foods are typical values. Deep-fried breads such as luchi are left out, because the databank counts all of the frying oil.
- **Meal plans:** each day is within 5% of your calorie target and reaches at least 90% of the protein target, or the app says that it does not. [`shared/diet.js`](shared/diet.js) lists the type and allergens of each food. This is general information, not medical advice. Always check labels if you have an allergy.
- **Personal records:** a heavier weight counts first, then more reps. The one-rep estimate uses the Epley formula.
- **Reminders and widget (Android only):** reminders can come several minutes late, because Android saves battery. With Health Connect as the step source, the widget's steps are as new as the last time the app was open. A reminder that falls due while the phone restarts appears once it has started.
- **Android steps:** come from the phone's step counter. See [how steps are counted](android-app/README.md#how-steps-are-counted).

All calorie figures are estimates. Sovereign is not a medical device and does not give medical advice.

## How it is built

```mermaid
flowchart LR
  subgraph Web
    A[React interface] --> B[Express API]
    B --> C[(SQLite or Turso)]
  end
  subgraph Android
    D[React interface] --> E[On-phone engine]
    E --> F[(Encrypted file)]
    G[Kotlin step service] --> E
  end
  B -. photo estimates .-> H[Gemini or Claude]
  D -. photo estimates .-> B
  E <-. optional sync .-> B
```

| Part | Tools |
| --- | --- |
| Interface | React 19, Vite, Motion, Lucide icons |
| Server | Node.js, Express 5, libSQL client (SQLite and Turso), Zod |
| Hosting | Vercel, Turso |
| Android | Capacitor 7, Kotlin, Android SDK 35 |
| Sign-in | SimpleWebAuthn (passkeys), OpenID Connect (Google, Apple), Nodemailer (account emails) |
| Photo estimates | Gemini Interactions API, or the Anthropic TypeScript SDK |

```text
├── api/             entry point for Vercel
├── server/          Express API, accounts, storage, photo analysis
├── shared/          exercises, foods, and the rules for goals, meal plans and records
├── src/             web interface
├── public/          icon and marble textures
├── docs/            screenshots
└── android-app/
    ├── src/         phone interface and on-phone engine
    ├── shared/      copies of the web app's shared files
    ├── test/        engine tests
    └── android/     Kotlin code, step counting and its tests
```

## Development

```bash
npm run dev     # web app with live reload on http://localhost:5173
npm test        # API and sync tests
npm run test:rollback   # checks that the previous version works on an upgraded database
```

For the Android app, see [`android-app/README.md`](android-app/README.md). To make a change, see [`CONTRIBUTING.md`](CONTRIBUTING.md). Releases are listed in [`CHANGELOG.md`](CHANGELOG.md), and going back to an earlier one is explained in [`ROLLBACK.md`](ROLLBACK.md).

## Privacy and security

- On the live site, your email address, profile and diary are stored in the project's Turso database, which the site's owner can access. To keep them to yourself, run your own copy, or use the Android app without sync.
- The live site's [privacy policy](https://sovereign-fitness.vercel.app/privacy.html) comes from `privacy.html`. If you host your own copy, change it to describe yours.
- No analytics, ads or trackers in either app.
- Web passwords are salted and hashed with scrypt. Sessions use HTTP-only cookies, and only a hash of each session token is stored.
- Reset links work once, expire after an hour and sign out every device. Only a hash of each link is stored.
- Sign-in, reset and photo requests are rate limited. Repeated wrong passwords for one account make the next try wait longer.
- Two-step login, when the server has a key for it, works with any authenticator app. Its secrets are encrypted with a key kept outside the database. Recovery codes are stored only as hashes.
- A strict Content Security Policy stops the pages from loading or running anything from other sites.
- The Android app needs no account. If you turn on sync, a copy of your profile and diary, and the steps counted by each phone, are stored in your account's database. Export and account deletion on the website include them. Without sync, they never leave the phone.
- Sync uses your password once to sign in and does not keep it. The phone appears in your list of signed-in devices, where you can sign it out.
- The Android app's data is encrypted on the phone and left out of Google cloud backups. Backup files can have a password.
- The AI key is never sent to the browser or included in the Android app.

Never commit `.env` or `data/`. Both are ignored by Git. To report a security problem, see [`SECURITY.md`](SECURITY.md).

## Known limits

**Not tested yet**

- The Android app on a physical phone. It was tested on an Android 15 emulator with simulated steps. Real step counting, Health Connect, and app lock with a fingerprint or face still need a check.
- Sync between two physical phones
- Photo estimates in the Android app with a real reply, and sign-in with Apple

**Good to know**

- Some phones stop background apps to save battery, which can pause step counting and delay reminders. The [installation guide](android-app/INSTALL.md) explains the setting to change.
- To sync, an account needs a password. If you signed up with Google, Apple or a passkey, set one first with **Forgot password**.
- You can use the web app before confirming your email address. Photo estimates need it confirmed.
- Signing up with an address that already has an account says so, which tells the visitor that the account exists.

## Licence and credits

Sovereign is released under the [MIT License](LICENSE). The fonts and icons keep their own licences.

Fonts: [Jost](https://fontsource.org/fonts/jost) and [Marcellus](https://fontsource.org/fonts/marcellus), under the SIL Open Font License. Icons: [Lucide](https://lucide.dev), under the ISC License.
