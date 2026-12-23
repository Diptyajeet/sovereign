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

If steps stop when the app is closed, your phone is probably saving battery. Open **Settings > Apps > Sovereign > Battery** and choose **Unrestricted**. This is common on Xiaomi, Oppo, Vivo, Realme, OnePlus and Samsung phones. Some also have an **Autostart** setting, which should be on. If you force stop the app, counting stays off until you open it again.

## Keep your data safe

Everything is stored only on the phone. Removing the app deletes it. Tap your initial at the top right, then **Save a backup**. The backup file holds your health diary, so keep it somewhere private.

When you install a newer Sovereign.apk later, install it over the old one. Do not remove the old one first, and your data stays.

## Photo calorie estimates (optional)

These need the Sovereign web app running on your computer, with a Claude key added to it. The web app's README explains the key. Claude charges your Claude account for each photo.

1. In the web app's `.env` file, set `HOST=0.0.0.0` and restart it with `npm start`.
2. Create an account in the web app if you have not already.
3. Find the computer's address: **Settings > Network & internet > Wi-Fi > your network**, next to **IPv4 address**. It looks like `192.168.1.5`.
4. In the phone app, tap your initial, then **Set up photo estimates**, and enter the address with your web app email and password.

The computer must be on, and the phone must be on the same Wi-Fi. If Windows asks whether to let Node.js through the firewall, allow it on private networks only.
