# Changelog

## 1.9.0 - 2027-01-01

### Added

- Photo calorie estimates can use Google Gemini instead of Claude. Set `GEMINI_API_KEY` on the server. Sovereign asks Google not to store the photos.

### Changed

- The website names the AI company that receives a photo before you choose one. The Android app and the privacy page name both possible companies.

## 1.8.1 - 2027-01-01

### Changed

- A bolder logo: the throne with cut-gold sides. It is the app icon, the splash screen and the themed icon on Android, and the icon of the website.
- A script that makes the private Android signing key, so the owner only types a password

## 1.8.0 - 2027-01-01

### Added

- Sleep log: when you went to bed, when you got up and how you felt, with a chart on the Progress page
- A summary of your last seven full days next to the seven before. Days without entries are left out, not counted as zero.
- Android: reminders for water, meals and workouts. Water reminders stop once you reach your goal, and workout reminders keep to your training days.
- Android: a home screen widget with today's steps, water and calories. It shows no numbers while app lock is on.

## 1.7.0 - 2027-01-01

### Added

- Meal plans for a day or a week, built from your calorie and protein targets, number of meals, food type, allergies and foods you do not want. They use plain rules and the app's own food list, not AI, and work offline on the phone.
- Common allergens for the foods in a plan. If you set an allergy, foods with that allergen and foods with unknown allergens are left out. The app reminds you to check labels.
- Swap a meal, add it to your diary, and see a shopping list. Each day shows its real total, and the app says so when no plan fits.
- Your own workout routines with sets, reps or seconds, and weights. Numbers from last time are filled in.
- Personal records and a progress chart for each exercise
- A weekly plan that puts a routine on each training day and shows it on the Today page

### Changed

- The food list moved to `shared/`, so both interfaces can use it.

## 1.6.0 - 2027-01-01

### Added

- An activity level for the calorie suggestion: sitting, light, active or very active. "Light" is the calculation used so far, so existing targets do not change.
- A calorie target check on the Progress page. After 14 days of food entries and 4 weigh-ins, it compares what you ate with your real weight trend and explains its suggestion. Nothing changes until you accept, and a step is at most 150 kcal a week. It keeps the lowest allowed targets and never suggests eating less to anyone under 18.
- Saved meals, and a button to log a food again today
- More than 70 Indian and Bengali foods with household portions such as 1 roti, 1 katori and 1 piece. Search also understands names such as "machher jhol" and "payesh". The values come from the Indian Nutrient Databank.
- Photo estimates can be paused on the server with `PHOTOS=off`

### Changed

- The name, portion and calories of every food can be edited before saving. Photo results are always marked as estimates, also in the diary.
- Photo estimates in the Android app use your website account, so a computer at home is no longer needed. Accounts with two-step login work too. The app says that the photo goes to the website and on to Anthropic.
- The database gets one new table for saved meals and settings. Earlier versions keep working with it.

## 1.5.0 - 2027-01-01

Android app only. **Not tested on a real phone yet.** The [checklist](android-app/INSTALL.md#test-step-counting-on-a-real-phone) covers what is left.

### Added

- Health Connect as an optional source of steps, on phones that have it. Sovereign asks only to read steps.
- Settings shows which source is active. Only one is used at a time, so steps are never counted twice.
- With Health Connect on, today's total updates by itself while the app is open

## 1.4.0 - 2027-01-01

### Added

- Optional sync between the Android app and a website account. It is off until you turn it on, and the app still works fully offline without an account.
- Before the first upload, the app explains that health data will be stored online, shows what will be joined and offers a backup
- Bring your diary to a new phone by signing in on the first screen
- Export and account deletion on the website include the steps counted by each phone
- Sync can be paused on the server with `SYNC=off`

### Changed

- The database gets new tables for sync. Nothing existing is changed, and earlier versions keep working with it.

## 1.3.0 - 2027-01-01

Android app only.

### Added

- Your diary, step history and photo login are now encrypted on the phone. Data from 1.0.0 is converted on the first start, and the old file is removed only after the new one has been read back.
- Optional app lock with your fingerprint, face or phone PIN
- Backups can be protected with a password. Backups from 1.0.0 still restore.
- The version number is shown in Settings

### Changed

- Release builds are signed with a private key, cannot be debugged and connect only over `https`. **This version does not install over 1.0.0.** Follow [Move from version 1.0.0](android-app/INSTALL.md#move-from-version-100) and save a backup first.
- Photo estimates through a home computer's `http` address work only in test builds
- Direct phone-to-phone transfer no longer copies the diary, because it could not be opened on the new phone. Use a backup.
- Build packages with known vulnerabilities were updated

### Fixed

- When the saved diary was damaged, restoring a backup failed too. It now works.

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
