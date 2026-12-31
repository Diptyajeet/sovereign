# Security

## Report a problem

Please do not open a public issue. Use **Report a vulnerability** on the repository's [Security tab](https://github.com/Diptyajeet/sovereign/security). Describe what is affected and how to reproduce it.

## Supported version

Only the latest release receives fixes.

## Running it safely

- By default the web app accepts connections from your own computer only.
- With `HOST=0.0.0.0` the connection is not encrypted. Use it only on a network you trust.
- On the internet, serve it over HTTPS and set `COOKIE_SECURE=1`. On Vercel this is automatic.
- Keep `TURSO_AUTH_TOKEN` in the host's settings, never in the repository. It gives full access to the database.
- Treat the Gmail app password, `GOOGLE_CLIENT_SECRET` and `APPLE_PRIVATE_KEY` the same way.
- Treat `TWO_STEP_KEY` the same way, and keep a copy. If it is lost or changed, authenticator codes stop working and people need a recovery code to sign in.
- Without Gmail settings, emails are printed in the terminal so you can test links. This never happens on Vercel or with `NODE_ENV=production`.
- Keep the Android signing key and its password outside the repository, with two private backups. See [Signed release](android-app/README.md#signed-release).
- Before an update, read [`ROLLBACK.md`](ROLLBACK.md) and make a backup.
- Set `APP_URL` to the site's real address. Reset links and provider sign-in are built from it, never from the request.
