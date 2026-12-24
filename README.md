<div align="center">
  <img src="public/icon.svg" width="88" alt="Sovereign icon: a gold throne on three steps">
  <h1>Sovereign</h1>
  <p><strong>A daily fitness app for the web and Android, set in white marble and gold.</strong></p>
  <p>Walk, train, drink and eat toward goals you set yourself. Each goal is a step up to the throne, and its gold edge fills as you go.</p>
  <p><strong><a href="https://sovereign-fitness.vercel.app">Open the live site</a></strong> · <a href="https://github.com/Diptyajeet/sovereign/releases/latest">Download for Android</a></p>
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
  <img src="docs/screenshots/web-progress.png" width="800" alt="The web app's Progress page: streak, steps, calories, minutes trained and weight">
</p>

<p align="center"><sub>Screenshots use sample data.</sub></p>

## Contents

- [Live site](#live-site)
- [Features](#features)
- [Two apps, one design](#two-apps-one-design)
- [Install on Android](#install-on-android)
- [Run the web app](#run-the-web-app)
- [Deploy your own](#deploy-your-own)
- [Photo calorie estimates](#photo-calorie-estimates)
- [How things are counted](#how-things-are-counted)
- [How it is built](#how-it-is-built)
- [Development](#development)
- [Privacy and security](#privacy-and-security)
- [Known limits](#known-limits)
- [Licence and credits](#licence-and-credits)

## Live site

**https://sovereign-fitness.vercel.app**

Create an account with an email address and password, and your diary is there on any device you sign in from. The site runs on Vercel, with its data in a Turso database in Mumbai.

Before you sign up:

- There is no password reset yet, so keep your password somewhere safe.
- Photo calorie estimates are switched off on the live site. Food search and manual entries work.
- You can export your data or delete your account and its records at any time in Settings.

## Features

- **Daily goals** for steps, workouts, water and calories, with your own training days and favourite workouts
- **Streaks and history** with charts, a 12-week activity grid and badges
- **Automatic step counting** on Android, including while the app is closed
- **Guided workouts** with animated figures, sets, timers and rests: 13 exercises and 3 routines
- **Food diary** with a built-in food list, manual entries, and protein, carbs and fat
- **Photo calorie estimates** with Claude (optional). You can edit the results before saving.
- **Weight log** with a trend line
- **Your data stays yours:** export from the web app, backup and restore on Android
- **Reduced motion** support

The leaderboard is a "coming soon" page. No ranking or sharing exists yet.

## Two apps, one design

| | Web app | Android app |
| --- | --- | --- |
| Location | repository root | [`android-app/`](android-app/) |
| Account | email and password | none |
| Data | Turso database on the live site, or a SQLite file on your own computer | one file on the phone |
| Steps | typed in, or estimated by a walk timer | counted by the phone, or typed in |
| Works offline | needs its server | yes, except photo estimates |
| Photo estimates | through the server | through your web app's server |

The two apps do not sync with each other.

## Install on Android

Needs Android 8 or newer.

1. Download `Sovereign.apk` from the [latest release](https://github.com/Diptyajeet/sovereign/releases/latest).
2. Follow the [installation guide](android-app/INSTALL.md).

The app is not in the Play Store, so Android asks you to allow the install.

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
| `ANTHROPIC_API_KEY` | none | Turns on photo calorie estimates |
| `PORT` | `4600` | Port the server listens on |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to allow other devices on your network |
| `COOKIE_SECURE` | off | Set to `1` when serving over HTTPS. Always on when hosted on Vercel. |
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

## Photo calorie estimates

Everything else works without this. Photo estimates use Claude (`claude-opus-5-6`), which bills your Claude Console account for each photo.

1. Create an API key at https://platform.claude.com
2. Put it in `.env` after `ANTHROPIC_API_KEY=`
3. Restart with `npm start`

The key stays on the server. Photos are shrunk on your device, sent to Anthropic for the estimate, and not saved by Sovereign. This model requires 30-day data retention on Anthropic's side. If it declines a photo, the request falls back to another Claude model.

To use photo estimates in the Android app, see the last section of the [installation guide](android-app/INSTALL.md#photo-calorie-estimates-optional).

## How things are counted

- **Food goal:** met between 80% and 110% of your calorie target.
- **Streak:** counts days when both the walking and workout goals are met. Rest days need only the walk. An unfinished today never breaks a streak.
- **Changed goals:** apply from today. Past days keep the goals they had.
- **Calories burned:** use MET values rounded from the 2024 Compendium of Physical Activities.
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
    E --> F[(JSON file)]
    G[Kotlin step service] --> E
  end
  B -. photo estimates .-> H[Claude]
  D -. photo estimates .-> B
```

| Part | Tools |
| --- | --- |
| Interface | React 19, Vite, Motion, Lucide icons |
| Server | Node.js, Express 5, libSQL client (SQLite and Turso), Zod |
| Hosting | Vercel, Turso |
| Android | Capacitor 7, Kotlin, Android SDK 35 |
| Photo estimates | Anthropic TypeScript SDK |

```text
├── api/             entry point for Vercel
├── server/          Express API, accounts, storage, photo analysis
├── shared/          exercises and goal rules used by server and interface
├── src/             web interface
├── public/          icon and marble textures
├── docs/            screenshots
└── android-app/
    ├── src/         phone interface and on-phone engine
    ├── shared/      copies of the exercises, goal rules and foods
    ├── test/        engine tests
    └── android/     Kotlin code, step counting and its tests
```

## Development

```bash
npm run dev     # web app with live reload on http://localhost:5173
npm test        # API tests
```

For the Android app, see [`android-app/README.md`](android-app/README.md). To make a change, see [`CONTRIBUTING.md`](CONTRIBUTING.md). Releases are listed in [`CHANGELOG.md`](CHANGELOG.md).

## Privacy and security

- On the live site, your email address, profile and diary are stored in the project's Turso database, which the site's owner can access. To keep them to yourself, run your own copy or use the Android app.
- No analytics, ads or trackers in either app.
- Web passwords are salted and hashed with scrypt. Sessions use HTTP-only cookies, and only a hash of each session token is stored.
- Sign-in and photo requests are rate limited.
- The Android app has no account. Its data is left out of Google cloud backups.
- The Claude key is never sent to the browser or included in the Android app.

Never commit `.env` or `data/`. Both are ignored by Git. To report a security problem, see [`SECURITY.md`](SECURITY.md).

## Known limits

- The web app has no password reset and does not check that an email address is yours.
- The Android app has been tested on an Android 15 emulator, with simulated steps. Counting on physical phones still needs testing.
- Photo estimates in the Android app have been tested only with a stand-in reply.
- Some phones stop background apps to save battery, which can pause step counting. The installation guide explains the setting to change.
- The released APK is a debug build, not a store release.

## Licence and credits

Sovereign is released under the [MIT License](LICENSE). The fonts and icons keep their own licences.

Fonts: [Jost](https://fontsource.org/fonts/jost) and [Marcellus](https://fontsource.org/fonts/marcellus), under the SIL Open Font License. Icons: [Lucide](https://lucide.dev), under the ISC License.
