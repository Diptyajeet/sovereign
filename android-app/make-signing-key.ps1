# Creates the private key that signs Sovereign's Android releases, and the settings file the build reads.
# Both are saved in .sovereign in your user folder, outside this project. Run it once, by the project owner.
param([string]$Folder = (Join-Path $HOME '.sovereign'), [securestring]$Password)
$ErrorActionPreference = 'Stop'
$key = Join-Path $Folder 'release.jks'; $settings = Join-Path $Folder 'key.properties'
if ((Test-Path $key) -or (Test-Path $settings)) { throw "There is already a key in $Folder. It was not changed." }
$keytool = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr\bin\keytool.exe'
if (-not (Test-Path $keytool)) { throw "keytool was not found at $keytool. Install Android Studio first." }

function Read-Plain([securestring]$value) { (New-Object Net.NetworkCredential('', $value)).Password }
if ($Password) { $plain = Read-Plain $Password } else {
  Write-Host 'Choose a long password and save it in your password manager first. Nothing is shown while you type.'
  $plain = Read-Plain (Read-Host 'Password' -AsSecureString)
  if ($plain -cne (Read-Plain (Read-Host 'Same password again' -AsSecureString))) { throw 'The two passwords differ. Nothing was created. Run this again.' }
}
if ($plain -notmatch '^[\x21-\x7E]{12,}$') { throw 'Use at least 12 letters, numbers or signs, without spaces. Nothing was created.' }

New-Item -ItemType Directory -Force $Folder | Out-Null
$env:SOVEREIGN_NEW_KEY = $plain
try {
  # Everyone can read the name inside a signed app, so it is the name of the app and not yours.
  & $keytool -genkeypair -keystore $key -alias sovereign -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Sovereign' -storepass:env SOVEREIGN_NEW_KEY -keypass:env SOVEREIGN_NEW_KEY
  if ($LASTEXITCODE -ne 0) { throw 'keytool could not create the key.' }
} finally { Remove-Item Env:\SOVEREIGN_NEW_KEY }
$safe = $plain.Replace('\', '\\')
$text = "storeFile=$($key.Replace('\', '/'))`nstorePassword=$safe`nkeyAlias=sovereign`nkeyPassword=$safe`n"
[IO.File]::WriteAllText($settings, $text, [Text.Encoding]::ASCII)
Write-Host "Done. Now make TWO private backups of this file, with its password: $key"
Write-Host 'Without them, a lost key means the installed app can never be updated again.'
