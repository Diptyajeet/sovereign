# Changelog

## Unreleased

- Released the project under the MIT License
- Put the web app online at https://sovereign-fitness.vercel.app
- The web server can now use a hosted Turso database as well as a local SQLite file. Existing local databases keep working.
- Sign-in and photo limits are kept in the database, so they also hold across several copies of the server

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
