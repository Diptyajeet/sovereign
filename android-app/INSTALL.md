# Put Sovereign on your Android phone

You need an Android phone on version 8 or newer. It takes about five minutes.

## Install

1. Get **Sovereign.apk** onto your phone. Any of these works:
   - On the phone, open the [latest release](https://github.com/Diptyajeet/sovereign/releases/latest) and tap **Sovereign.apk** to download it.
   - Or download it on a computer and plug the phone into the computer with a USB cable. On the phone, tap the USB notification and choose **File transfer**. Then drag the file into the phone's **Download** folder.
   - Or upload it to your own Google Drive and open it from the Drive app on the phone.
2. On the phone, open the **Files** app, go to **Downloads**, and tap **Sovereign.apk**.
3. The first time, Android says it does not allow apps from this source. Tap **Settings**, turn on **Allow from this source**, and go back.
4. Tap **Install**. If Play Protect says it does not recognise the app, that is expected: it is not published in the Play Store. Tap **More details**, then **Install anyway**.
5. Open **Sovereign**, enter your name and choose your goals.
6. On the last screen, tap **Turn on step counting** and allow **Physical activity**. Allow notifications too if you want to see your running total.

After installing, you can turn **Allow from this source** off again.

## Check that steps are counted

Walk about 50 steps with the phone on you, wait half a minute, then open the app. The number may differ by a few steps. Steps from before you turned counting on are not included.

### Use Health Connect instead

If your watch or another app already writes steps to Health Connect, open Settings in Sovereign and tap **Use Health Connect instead**. Allow reading **Steps**; nothing else is asked for. The button is missing on phones without Health Connect. To go back, tap **Use this phone’s counter**.

### Test step counting on a real phone

Step counting has only been tested on an emulator. Do each test with the phone's counter first, then again with Health Connect if you use it.

- [ ] **50 steps:** note today's total, walk 50 counted steps with the phone in a pocket and wait a minute. The total should rise by about 45 to 55.
- [ ] **App closed:** swipe the app away, walk 50 steps, wait a minute and open it. They should be there.
- [ ] **Phone restarted:** restart, unlock, wait two minutes without opening the app, walk 50 steps, then open it. The old total should still be there, with the new steps added.
- [ ] **Overnight:** leave the phone overnight. In the morning, today should start near 0 and yesterday should keep its total.
- [ ] **Battery saver on:** turn it on, close the app, walk 50 steps, wait 15 minutes and open it.
- [ ] **Health Connect only:** the total should match the one shown in Health Connect for today, and not be the sum of both sources.

Write down the phone model, the Android version and any test that failed.

If steps stop when the app is closed, your phone is probably saving battery. Open **Settings > Apps > Sovereign > Battery** and choose **Unrestricted**. This is common on Xiaomi, Oppo, Vivo, Realme, OnePlus and Samsung phones. Some also have an **Autostart** setting, which should be on. If you force stop the app, counting stays off until you open it again.

## Reminders and the widget

- **Reminders:** open Settings in Sovereign and turn on **Water**, **Meals** or **Workout** under Reminders. Allow notifications when asked. They can come several minutes late. If they do not come at all, set the battery option above to **Unrestricted**.
- **Widget:** hold an empty spot on the home screen, tap **Widgets**, find Sovereign and drag it out. With app lock on, it shows no numbers.

To check them on a real phone:

- [ ] Set a meal reminder a few minutes ahead, close the app and lock the phone. It should come within about 15 minutes.
- [ ] Restart the phone. The next reminder should still come.
- [ ] Set a reminder two minutes ahead and restart the phone at once. It should appear after the restart, up to an hour late.
- [ ] Log a glass of water. The widget should show it at once.

## Move from version 1.0.0

Version 1.0.0 was signed with a test key. Newer versions use a private key, so Android refuses to install them over 1.0.0. You need to do this once:

1. In the old app, tap your initial at the top right, then **Save a backup**. Save it in **Downloads**.
2. **Open the Files app and check that the backup is there.** Its name starts with `sovereign-backup`. Removing the old app deletes the diary inside it, so do not continue without this file.
3. Remove the old app.
4. Install the new Sovereign.apk as described above.
5. On the first screen, tap **Restore from a backup file** and choose the backup.
6. Check your diary, then turn step counting on again in Settings. Turn on photo estimates again if you use them.

The backup from 1.0.0 is not protected by a password. Once your diary is back, save a new one with a password and delete the old file.

Later versions install over this one, and your data stays. Save a backup before each update anyway.

## Keep your data safe

Your diary, step history and photo login are encrypted on the phone, with a key that cannot leave it. Removing the app deletes them.

- **Backups:** tap your initial, then **Save a backup**. Choose a password so nobody else can read the file. Write the password down: if you forget it, nobody can open that backup.
- **New phone:** use [sync](#sync-with-the-website-optional) or a backup. Android's own phone-to-phone copy does not move the diary, because the key stays on the old phone. To use a backup, copy the file over and restore it in the new app.
- **App lock:** in Settings, tap **Turn on app lock**. Sovereign then asks for your fingerprint, face or phone PIN when you open it, and after 30 seconds away. The phone needs a screen lock. The step notification still shows your count.

## Sync with the website (optional)

Sync keeps the same diary on the website and on your phones. Leave it off and nothing leaves your phone.

1. Tap your initial, then **Set up sync**. Sign in with your website email and password. If you use two-step login, enter the code next.
2. Check what will be joined. Save a backup, because joining cannot be undone.
3. Tap **Store online and sync**. From now on your health data is also stored in your website account.

If you sign in to the website with Google or a passkey, choose **Forgot password** there first to set a password.

On a new phone, tap **Bring my diary from my account** on the first screen. **Stop syncing** in Settings leaves the diary on the phone and in your account. To remove the online copy, delete your account on the website.

If you use two phones, a day shows the higher of their two step counts, not the sum.

## Photo calorie estimates (optional)

These use your account on the Sovereign website. They work once the website's owner has added a Gemini or Claude key, which is not the case on the live site yet. Your email address must be confirmed on the website.

1. In the phone app, tap your initial, then **Turn on photo estimates**.
2. If you sync, it uses the same account. Otherwise sign in with your website email and password, and a code if you use two-step login.
3. Take a photo under **Add food**. Check the name, portion and calories before you save. The result is an estimate.

Each photo goes to the website and on to the AI service it uses: Google (Gemini) or Anthropic (Claude). Sovereign does not keep it.

If you run your own copy of the website, choose **Use your own Sovereign website** and enter its `https://` address. A computer at home with an `http://` address works only with a test build. See the [developer guide](README.md#photo-estimates-through-a-home-computer).
