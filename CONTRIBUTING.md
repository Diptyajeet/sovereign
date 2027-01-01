# Contributing

Open an issue before starting a large change, so the approach can be agreed first.

## Set up

Follow [Run the web app](README.md#run-the-web-app), or [`android-app/README.md`](android-app/README.md) for Android.

## Before opening a pull request

1. Run `npm test` and `npm run build` in the repository root for web changes.
2. For Android changes, run `npm test` in `android-app/` and `:app:testDebugUnitTest` with Gradle.
3. Check changed screens on a narrow phone, with large text and with reduced motion.
4. Add a test for any change to goals, streaks or step counting.

## Shared rules

Everything in `shared/` is copied into `android-app/shared/`. Files with the same name in both `src/` folders and listed in `server/security.test.js` are copies too. Change both copies together, or the two apps will count differently.

## Licence

Contributions are released under the [MIT License](LICENSE).

## Never commit

- `.env`, API keys or signing keys
- `data/`, or any real health data, including in screenshots
