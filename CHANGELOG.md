# Changelog

## 1.2.0 - 2027-01-01

Web app only.

### Added

- Confirm your email address with a link. Existing accounts keep working and are asked once in the app.
- Two-step login with an authenticator app, and 10 single-use recovery codes. It appears once `TWO_STEP_KEY` is set on the server.
- Settings lets you change your password, see where you are signed in, sign out one device or sign out everywhere
- Repeated wrong passwords make the next try wait longer, up to 15 minutes. Browsers you have used before are not slowed down by other people's guesses.
- Photo estimates need a confirmed email and have daily and monthly limits
- New sign-ups can be paused with `SIGNUPS=off`
- The version number is shown in Settings
- `ROLLBACK.md`, and `npm run test:rollback`, which checks that the previous version still works on an upgraded database

### Changed

- Database changes are now numbered and applied once each. They only add tables.
- Pages are sent with a strict Content Security Policy and, over HTTPS, Strict Transport Security
- Asking for a reset link gives the same answer in the same time, whether or not the account exists
- Data export includes your devices and photo estimate counts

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
