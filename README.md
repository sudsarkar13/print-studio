# Print Studio

Print receipts, labels, QR codes, pictures, line art and text on an SC03h "iPrint" thermal printer from a computer or an Android phone.

## The app

Print Studio is a Rust app made with [Tauri](https://tauri.app). Rust runs the printer, the shop and the updates; the screens are the web page in `src`.

    npm install
    npx tauri build                       # an app and installer for this computer
    npx tauri android build --apk         # needs ANDROID_HOME and NDK_HOME

It finds the printer over Bluetooth Low Energy, so there is nothing to pair. The USB-C cable only charges it. Close the iPrint app on your phone first: the printer talks to one device at a time.

`npm start` still opens the older browser version at http://localhost:5180, for working on the screens. It has no shop and no updates.

| | Printing | Shop | Updates |
|---|---|---|---|
| Mac with an Apple chip, Windows, Linux | yes | yes | downloads and installs by itself |
| Android | yes | yes | downloads on Wi-Fi and installs by itself, once allowed |
| Linux older than Ubuntu 24.04, Fedora 39 or Debian 13 | no: the database needs GLIBC 2.38 | | |
| Mac with an Intel chip | no build: the database has none | | |

## The shop

Products and sales are kept in PostgreSQL 18, which runs inside the app through [Oliphaunt](https://oliphaunt.dev). The rules (totals, stock, sale numbers, cancelling) are SQL functions in `src-tauri/src/shop/functions.sql`, so they are the same on every system. Table changes go in a new file added to `MIGRATIONS` in `shop/mod.rs`; never edit one that has been released.

**Shop → Records** shows all of it as tables: search, filter, sort, type into a cell, and save as a spreadsheet. Its searches are in the same SQL file (`shop.records`). Removing a product or a sale only hides it, so sale numbers are never used twice and it can be put back.

A backup is written each day something is sold, and before a restore or an update. The last 30 are kept in the app's data folder under `shop/backups`.

## Updates

The app looks for a new version when it opens and every six hours, downloads it, checks its signature, and installs it when the person presses the button or closes the app. It never does so during a print.

On Android the person first allows it once: **Setup → Let it update itself**. New versions then download on Wi-Fi and install a minute after the person leaves the app. On mobile data the app says there is a new version and waits to be asked. Android 11 and older, and Xiaomi, Redmi and POCO phones, insist on asking each time: there the person presses **Update now** and confirms.

To publish one, run `node scripts/set-version.mjs 1.0.1`, commit, and push a tag such as `v1.0.1`. `.github/workflows/release.yml` builds every system and publishes only when all of them have worked.

A version with a dash, such as `1.1.0-beta.1`, is published as a pre-release. Installed apps are not offered pre-releases, and a pre-release is not offered the next one: install those by hand. It is offered the full release when that comes out.

Two signing keys are in `~/.tauri`: `print-studio-updater.key` for computers, and `print-studio-android.jks` with its password in `print-studio-android.properties` for Android. **Keep copies of all three files somewhere safe.** Installed apps accept updates signed with these keys only. If they are lost, everyone has to remove the app and install it again.

## Anatomy plates

The Line art library includes plates from Gray's Anatomy (1918), which is in the public domain. The app carries small copies in `public/anatomy`. They are made from the full-size ones, which are kept in `plates` and not in Git (about 89 MB):

    python3 scripts/fetch-anatomy.py --contact you@example.org
    node scripts/build-app-plates.mjs

Names on the plates: `scripts/read-labels.swift` reads the lettering with macOS text recognition and
`scripts/build-labels.mjs` keeps only complete names that the book itself uses. Plates where most
names were read print with numbers and a key in large type. The others keep the book's lettering, and
the page says how many strips make it readable.

Wikimedia asks programs for a contact address before it allows many full-size downloads.

## Code

- `src-tauri/src`: the app. `protocol.rs` and `printer.rs` run the printer, `ble.rs` is the Bluetooth link, `linux.rs` the link to a paired printer on Linux, `shop/` the database, `updates.rs` the updates.
- `src-tauri/shop-android`: what needs Kotlin on Android: the database, through Oliphaunt's Kotlin kit, and installing new versions.
- `src/core`: what the screens share, and the browser version's own printer code.
- `src/print`: page layout, receipts, labels, codes and money. Borders are in `borders.ts`, labelled diagrams in `diagrams/`, and plate names in `anatomy.data.json`.
- `scripts/build-graphics.mjs`: chooses the built-in graphics from Phosphor Icons (MIT) and sorts them into categories.
- `src/ui`: the screens.
- `brand/logo.svg`: the logo. The icons in `src-tauri/icons` are made from it with `npx tauri icon`.
- `server`: only for the browser version. Passes bytes between the page and the paired printer. Only this computer can use it. `server/link` holds the Bluetooth link. On a Mac it is a small app, built on first use, which needs Apple's command line tools (`xcode-select --install`). On Linux it is `link.py`, which needs `python3` and `bluetoothctl`.
- `npm test` and `cargo test --manifest-path src-tauri/Cargo.toml`: check printing against a simulated printer, scan every printed code, and run a day of sales on a real database.

The protocol follows the iPrint app's SC03h profile as documented by [NuPrint](https://github.com/wapenshaw/nuprint).
Do not send command `A6`: it is reported to crash this printer.
