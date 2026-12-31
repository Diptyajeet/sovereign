# Changelog

## 1.1.0 - 2026-12-31

Web app only. The Android app stays at 1.0.0.

### Added

- The web app is online at https://sovereign-fitness.vercel.app
- Sign in with a passkey, using your fingerprint, face or device PIN
- Sign in with Google or Apple, and password reset by email. Each one appears once its keys are set on the server.
- Settings lists your ways to sign in, and lets you add or remove passkeys
- Privacy policy page, linked from sign-in and Settings
- The server can use a hosted Turso database as well as a local SQLite file. Existing local databases keep working.

### Changed

- You stay signed in for 30 days after your last visit, and returning visitors see the sign-in form first
- Password boxes work properly with password managers and have a show button
- Sign-in and photo limits are kept in the database, so they also hold across several copies of the server
- The project is released under the MIT License

## 1.0.0 - 2026-12-23

First release.

### Web app

- Accounts, goals, streaks, history, badges and data export
- Guided workouts with animated figures, timers and rests
- Food diary with search, manual entry and optional photo estimates
- Water, weight and a walk timer

### Android app

- The same goals, workouts and food diary, working offline without an account
- Automatic step counting that continues in the background, across midnight and after a restart
- Backup and restore
- Optional photo estimates through the web app's server
