# Sovereign for Android

The Sovereign fitness app as an installable Android app. It works offline and keeps all data on the phone, unless the user turns on sync. To install it, see [INSTALL.md](INSTALL.md).

## How it fits together

- `src/`: the React interface, adapted from the web app
- `src/engine.js`: all data and rules (goals, streaks, history, backup). It replaces the web app's server and answers the same calls.
- `src/locked-backup.js`: password-protected backups
- `src/state.js`: small rules shared by the engine and sync
- `src/sync-state.js`: which changes wait to be sent, storing the server's answer, and joining two diaries
- `src/sync-loop.js`, `src/sync.js`: the sync rounds, signing in, and when to sync. `server/sync.test.js` in the web app tests this code against the real server.
- `src/server.js`, `src/address.js`: calls to a Sovereign server
- `src/reminders.js`: reminder settings and the times that follow from them
- `src/photo.js`: optional photo estimates through the website account
- `shared/`: exercises, goal rules and foods, copied from the web app
- `android/app/src/main/java/app/sovereign/fitness/`
  - `StepLedger.kt`: turns the phone's step counter into steps per day, including restarts and midnight. Plain Kotlin with no Android code.
  - `Vault.kt`, `PhoneKey.kt`: encryption, with the key held in the Android Keystore
  - `SealedFile.kt`: the encrypted diary, and the move from the plain file of version 1.0.0
  - `Health.kt`: reads daily steps from Health Connect
  - `StepStore.kt`: saves the ledger, encrypted
  - `AppLock.kt`, `MainActivity.kt`: the optional app lock
  - `Reminders.kt`, `ReminderPlan.kt`: reminder notifications, and when they are due
  - `DayWidget.kt`: the home screen widget
  - `StepService.kt`: the background counter with its notification, a 15-minute safety check, and the restart after a reboot
  - `SovereignPlugin.kt`: the bridge between the interface and the phone
- `android/app/src/sim/`: a second build with a stand-in step sensor that `adb` can drive. For testing only.

## Build

Needs Node 22.13+, Android SDK 35 and Java 21 (the one inside Android Studio works). Tell Gradle where the SDK is, either with the `ANDROID_HOME` variable or in `android/local.properties`:

```
sdk.dir=C\:/Users/you/AppData/Local/Android/Sdk
```

Then, on Windows:

```
npm install
npm test
npm run sync
cd android
set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

On macOS or Linux, set `JAVA_HOME` with `export` and use `./gradlew`.

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. The build is set never to download Android SDK parts by itself.

It is a debug build for testing, signed with the debug key of the computer that built it. Never give it to users.

## Signed release

Only the project owner does this. The key proves that an update comes from you. **If you lose the key or its password, you can never update the installed app again.** Users would have to remove it and start over.

1. Create the key once, in PowerShell. It asks for a password and your name. Use a long password from your password manager.

   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.sovereign"
   ```

   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -keystore "$HOME\.sovereign\release.jks" -alias sovereign -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Create the text file `.sovereign\key.properties` in your user folder. Use forward slashes in the path. Both passwords are the one you just chose.

   ```
   storeFile=C:/Users/you/.sovereign/release.jks
   storePassword=...
   keyAlias=sovereign
   keyPassword=...
   ```

3. Keep **two private backups** of `release.jks` and its password, in different places, such as a password manager and a USB drive.
4. Build with `gradlew.bat :app:assembleRelease`. The APK is `android/app/build/outputs/apk/release/app-release.apk`.
5. Keep every signed APK you release.

The key never belongs in this repository, and the build refuses one placed inside it. To keep `key.properties` somewhere else, set `SOVEREIGN_KEY_PROPERTIES` to its full path.

Before each release, raise `versionCode` in `android/app/build.gradle` and `version` in `package.json`. Android refuses to install a lower `versionCode` over a higher one.

A release build cannot be inspected with a debugger or Chrome's developer tools, and it connects only over `https`.

## Photo estimates through a home computer

Only debug builds accept plain `http`, and only for home-network addresses.

1. In the web app's `.env` file, set `HOST=0.0.0.0` and restart it with `npm start`.
2. Find the computer's address: **Settings > Network & internet > Wi-Fi > your network**, next to **IPv4 address**.
3. In the app, open **Turn on photo estimates**, choose **Use your own Sovereign website** and enter that address, such as `192.168.1.5`, with your web app email and password.

The phone must be on the same Wi-Fi. If Windows asks whether to let Node.js through the firewall, allow it on private networks only.

Capacitor 7 is used on purpose: it matches Android SDK 35. Newer versions need a newer SDK.

## Test sync with a local server

In a debug build, choose **Use your own Sovereign website** and enter the computer's address. From the emulator that is `http://10.0.2.2:4600`.

The app uses `connect-client` 1.1.0-alpha11, an early version, because the finished 1.1.0 needs Android SDK 36 and a newer build plugin.

## Drive the stand-in step sensor

```
gradlew.bat :app:assembleSim
adb shell am broadcast -n app.sovereign.fitness.sim/app.sovereign.fitness.SimReceiver --el counter 5000
```

The first number is the starting point. Each later number adds the difference.

## How steps are counted

- The hardware counter gives steps since the phone was switched on. Only the difference between readings is added.
- After a restart, the new count is added from zero.
- Steps that span midnight are shared between the days by time. While counting runs normally, the gap is seconds. After a long gap it is an estimate.
- Steps walked while the phone is restarting, or just before it, can be missed.
- Health Connect can replace the phone's counter where it is installed. Only one of the two is read at a time. On the day of a switch, the higher number is kept, because both may have seen the same walk.
- Health Connect is read when the app opens and every 20 seconds while it stays open. Nothing runs in the background for it.
- Typed steps are kept apart from counted ones, and the day shows the sum.

## Reminders and the widget

- One alarm is set at a time, for the next reminder. It needs no exact-alarm permission, so Android may deliver it several minutes late. A reminder more than an hour late is dropped.
- Reminder settings and the day's numbers for the widget are stored encrypted with the steps. Settings are not part of sync or backups.
- Reminders are set again after a restart, an update of the app and a change of the clock or time zone.
- The widget changes when the app does, when steps are counted, and about every 30 minutes. With app lock on, it shows no numbers.

## Privacy

No analytics or ads, and no account needed. The interface cannot reach the internet. The only network requests are optional sync and photo estimates, sent to the website the user signs in to. Release builds accept only `https` addresses. The Claude key stays on the server and is never in the app.

The diary, step history and the logins for sync and photos are encrypted with AES-256-GCM. The key is held in the Android Keystore and cannot be copied off the phone, so data is left out of Google cloud backups and of direct phone-to-phone transfer. A backup or sync is the way to move. With a password they are encrypted too (PBKDF2 with 600,000 rounds, then AES-256-GCM). Without one they are readable by anyone.

The app lock hides the app behind Android's own fingerprint, face or PIN check. It protects against someone holding your unlocked phone. It does not add a second layer of encryption.
