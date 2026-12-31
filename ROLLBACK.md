# Going back to an earlier version

Use this when a new version causes trouble. Nothing here runs by itself. The project owner decides on each step that touches the live site.

## Why it is safe

- Database updates only add tables. They never rename, change or remove what an earlier version uses.
- Before publishing, `npm run test:rollback -- <live tag>` runs the live version, upgrades, goes back to the live version on the same database, and upgrades again. It uses sample data and must end with "Rollback works."
- Never undo a database update. The extra tables do no harm to an earlier version.

The web and local steps for the code were tested with `npm run test:rollback`. The Turso backup commands below have not been tried on the live database yet.

## Before publishing a new version

1. Run `npm test` and `npm run test:rollback -- <live tag>`.
2. Write down the live deployment's address: `vercel ls --prod`
3. Back up the live database to a file outside this project: `turso db shell <database> .dump > backup.sql`. The file holds private data. Never commit it.
4. Test the backup: `turso db create restore-test --from-dump backup.sql`, look inside, then delete that test database.

## First try a switch

Some problems do not need a rollback. Change the setting on Vercel, then deploy the **same** version again.

| Problem | Setting |
| --- | --- |
| Photo estimates cost too much or fail | `PHOTOS=off` |
| Sync misbehaves | `SYNC=off`. Phones keep everything and catch up when it is back. |
| Too many fake accounts | `SIGNUPS=off` |
| Emails fail | Remove `GMAIL_USER`. Reset links and email confirmation disappear until it is back. |

Do not remove `TWO_STEP_KEY`. People with two-step login would need their recovery codes.

## Web app

1. Choose the last good deployment from `vercel ls --prod`.
2. Run `vercel rollback <deployment address>`. This changes only the code. The database stays as it is.
3. Open the site, sign in, and add and remove one entry.
4. Fix the problem in a new version with a higher number. Never move or reuse a tag.
5. After a rollback, Vercel does not make new deployments live by itself. Use `vercel promote <deployment address>` for the fixed version.

Settings are fixed into each deployment, so a rollback also brings back the settings from that time.

### Going back from this version to 1.1.0

- Everyone stays signed in, and all entries, passwords and passkeys keep working.
- **Two-step login is not asked for.** Version 1.1.0 does not know about it, so a password alone is enough until the newer version is back.
- Login delays for one account, email confirmation, the device list, and the photo limits per day and month are missing too. Version 1.1.0 still limits requests. Keep photo estimates off while it is live.

### Going back from 1.4.0 to an earlier version

- Phones cannot sync. The app says so, keeps working, and sends its changes when 1.4.0 is back.
- Entries that came from a phone stay on the website and can be edited or deleted there. The database itself records those changes, so phones hear about them later and deleted entries stay deleted.
- **Exports leave out the counted steps of each phone.** The daily totals are still included.
- Deleting an account still removes everything sync stored.

### Going back from 1.8.0 to an earlier version

- The sleep log and the weekly summary are hidden. Sleep entries stay in the database and are back with 1.8.0.

### Going back from 1.7.0 to an earlier version

- Meal plans, own routines, the weekly plan and personal records are hidden but stay in the database. They are back with 1.7.0.
- Workouts done with an own routine stay in the diary. Earlier versions show them as "custom".

### Going back from 1.6.0 to an earlier version

- Saved meals, the activity level and answers to calorie suggestions are hidden but stay in the database. They are back with 1.6.0.
- **Exports leave them out.** Deleting an account still removes them.
- Calorie targets that people accepted stay as they are.
- `PHOTOS=off` is not understood. Use `PHOTO_DAILY_SITE=0` instead.

## Database

Restore a backup only if data was damaged, because everything saved after the backup is lost.

1. Create a **new** database from the backup. Leave the damaged one alone.
2. Point `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` at it, and deploy.
3. Keep the old database until the owner has checked the site.

## Local copy

Stop the app, copy the `data` folder somewhere safe, then `git switch --detach <tag>`, `npm install` and `npm start`.

## Android app

Android does not install a lower version over a higher one, and uninstalling deletes the diary. Before each release, keep the signed APK and remind people to save a backup.

1. Do not uninstall. Save a backup in the app's Settings first, and check that the file exists.
2. Build the last good code again as a **new** release with a higher `versionCode` and version, signed with the same key.
3. Install it over the current app. The diary stays.

### Going back from 1.8.0

- Reminders stop, the widget disappears from the home screen, and sleep entries are hidden. The reminder settings may have to be set again after returning to 1.8.0.

### Going back from 1.7.0

- Meal plans, own routines and records are hidden, and 1.7.0 finds them again.
- **A backup that contains a workout done with an own routine cannot be restored in an earlier version**, because those versions do not know that kind of workout. Keep an older backup too, or restore in 1.7.0.

### Going back from 1.6.0

- Saved meals and the activity level are hidden. Keep the diary file as it is: 1.6.0 finds them again.
- Photo estimates that use the sync sign-in stop working in earlier code. Turn them off first.

### Going back from 1.5.0

- Health Connect is no longer read. People who chose it need to turn on the phone's own counter in Settings. Steps already saved stay.
- Keep `StepStore.kt` and `StepLedger.kt` from 1.5.0 if you can, so the saved step source is understood.

### Going back from 1.4.0

- Ask people to stop syncing first. The 1.3.0 code ignores sync, so edits made with it are not marked to be sent. New entries are found and sent once 1.4.0 is back, but changes to steps, water and goals from that time are not. Stopping sync and turning it on again joins them.
- Backups keep the same format and still restore in 1.0.0 and 1.3.0.

### Going back from 1.3.0

- **Never release the 1.0.0 code again as it was.** It cannot read the encrypted diary and would start empty. Keep `Vault.kt`, `PhoneKey.kt`, `SealedFile.kt` and `StepStore.kt`, and undo only the part that causes trouble.
- To return to the 1.0.0 app itself: save a backup **without** a password, check the file, remove the new app, install 1.0.0 and restore. Version 1.0.0 cannot open a backup that has a password.
- Version 1.0.0 has no encryption, no app lock and no protected backups, and it accepts `http` on a home network.
- Someone who removed 1.0.0 should keep its backup file until they have checked the new app.
