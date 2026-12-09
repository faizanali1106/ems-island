<p align="center">
  <img src="build/icon.png" width="104" alt="" />
</p>

<h1 align="center">EMS Island</h1>

<p align="center">
  <strong>Your attendance, docked to the edge of your screen.</strong><br />
  A small desktop app for Windows and Linux that shows your working day from the BNB Ops Hub (EMS).
</p>

<p align="center">
  <img src="docs/preview.png" width="780" alt="EMS Island: a slim pill with a status dot, progress bar and hours worked, and the panel it opens into with a live timer, check-in time, break history and attendance buttons" />
</p>

<p align="center"><sub>Left: idle. Right: on hover. Shown with demo data.</sub></p>

## Download

<p align="center">
  <a href="https://github.com/faizanali1106/ems-island/releases/latest/download/EMS-Island-win-x64.exe"><img src="docs/download-windows.svg" height="56" alt="Download for Windows (.exe)" /></a>
  &nbsp;
  <a href="https://github.com/faizanali1106/ems-island/releases/latest/download/EMS-Island-linux-amd64.deb"><img src="docs/download-linux-deb.svg" height="56" alt="Download for Linux, Ubuntu and Debian (.deb)" /></a>
  &nbsp;
  <a href="https://github.com/faizanali1106/ems-island/releases/latest/download/EMS-Island-linux-x86_64.AppImage"><img src="docs/download-linux-appimage.svg" height="56" alt="Linux AppImage for other distros" /></a>
</p>

| Your computer | Use |
| --- | --- |
| Windows 10 or 11 | **Download for Windows** |
| Ubuntu or Debian | **Download for Linux** |
| Any other Linux | **Linux AppImage** |
| macOS | Not available yet. See [macOS: help wanted](#macos-help-wanted) |

You need a Bit and Bytes EMS account to sign in. Older versions are on the [releases page](https://github.com/faizanali1106/ems-island/releases).

> This is an early version. It has been run on Ubuntu (GNOME on Wayland). The Windows installer builds, but nobody has reported running it yet, so open an issue if something is off.

## What it does

- **Always in view.** A slim pill sits on the left or right edge of your screen, above every other window. A dot shows whether you are working or on break, and a bar fills as your day goes.
- **Details on hover.** Live timer, check-in time, shift start, break total and break history.
- **Attendance buttons.** Check in, Start break, End break and Check out take you to the EMS to finish the action there.
- **Yours to place.** Pick the edge, the screen, the position and how see-through it is from the tray icon. It can start when you log in.

## Install

The app is not signed with a paid developer certificate, so Windows asks once before running it.

<details>
<summary><strong>Windows</strong></summary>

1. Run the downloaded installer.
2. If Windows shows "Windows protected your PC", press **More info**, then **Run anyway**.
3. The pill appears on the right edge of your screen and an icon appears in the system tray.

</details>

<details>
<summary><strong>Linux</strong></summary>

Ubuntu or Debian:

```bash
sudo apt install ./EMS-Island-linux-amd64.deb
```

Then start **EMS Island** from the app launcher.

AppImage (needs FUSE 2: `sudo apt install libfuse2` on Ubuntu):

```bash
chmod +x EMS-Island-linux-x86_64.AppImage && ./EMS-Island-linux-x86_64.AppImage
```

On GNOME the tray icon needs the AppIndicator extension, which Ubuntu ships switched on. The app always runs in X11 mode (through XWayland on a Wayland session), because always-on-top is not reliable for native Wayland windows.

</details>

## Getting started

1. Hover the pill and press **Sign in**.
2. The EMS login page opens in the app's own window. Sign in there as usual; the window closes by itself.
3. The pill now follows your day: it ticks every second and checks with the EMS about once a minute.

When your EMS session expires the island shows **Sign in** again. Settings and **Quit** are in the tray icon's menu.

| Setting | What it does |
| --- | --- |
| Screen edge | Left or right |
| Screen | Which monitor |
| Position along the edge | Where on the edge the pill sits |
| Opacity when collapsed | How see-through the pill is while idle |
| Expand on | Hover or click |
| Start on login | Starts the app when you log in |
| Show island | Hide it without quitting |
| Data | Live EMS, or demo data that never contacts the EMS |

## What the buttons do

The island is careful with anything that changes your attendance.

- **Start break, End break, Check out** run from the island (tap once, then **Tap to confirm**). Set an action to `false` in the settings file if you want that button to open the EMS page instead (`↗`).
- **Check in** always opens the EMS page. It can ask for a daily report or leave first, and that form is finished there.
- **Check out** while the EMS has it locked (for example under the minimum hours) sends nothing and shows the EMS's own message.
- The app never works around an EMS rule. If the EMS wants a leave request or a daily report first, you get its message and the page.

Settings file (also used for edge, opacity, and the rest of the tray options that the settings window covers):

- Linux: `~/.config/ems-island/settings.json`
- Windows: `%APPDATA%\ems-island\settings.json`
- macOS: `~/Library/Application Support/ems-island/settings.json`

```json
"directActions": { "startBreak": true, "endBreak": true, "checkOut": true }
```

## Updates

From **0.1.3** onward the Windows installer and the Linux **AppImage** check GitHub Releases for a newer build, download it in the background, then show **Restart to update** in the tray menu.

- People on an older build (before auto-update) need to install **0.1.3** once by hand. After that, later releases can arrive from the tray.
- The `.deb` package does not auto-update; use the AppImage if you want that, or install each new `.deb` yourself.

## Privacy

- Your password is typed into the EMS's own login page inside the app. The app never reads it, stores it or logs it.
- Only the EMS session cookie is kept, in the app's private browser profile inside the settings folder above.
- The app talks to `ems.bitandbytes.net` for attendance, and to GitHub Releases only to check for and download app updates.

## macOS: help wanted

There is no macOS download yet. What exists:

- The code has a macOS path: no Dock icon (menu-bar app), click-through handled with `setIgnoreMouseEvents` because macOS has no window shapes, and start on login through `app.setLoginItemSettings`. See `USE_SHAPE` in `src/app.js` and the `hitTest` handling in `src/renderer/island.js`.
- `package.json` has the build settings under `build.mac`: `.dmg` for arm64 and x64, ad-hoc signed (`identity: "-"`, `hardenedRuntime: false`), `LSUIElement` set.
- None of it has run on a Mac. The release workflow's macOS job never started: GitHub left it "waiting for a runner" until it gave up, so there is no build log to learn from.

If you have a Mac, the quickest check is to clone the repo and run `npm install`, `npm run start:mock`, then `npm run dist`. To try it on GitHub instead, run the **Release** workflow by hand from the Actions tab with **Also build macOS** ticked. Fixes and reports are welcome as issues or pull requests.

## Development

Needs Node.js 22 or newer.

```bash
npm install
```

```bash
npm start
```

```bash
npm run start:mock
```

`start:mock` runs with demo data and never contacts the EMS. Use it for any work on the interface. Please do not test attendance actions against the real EMS without meaning to change your own attendance.

| Path | What is in it |
| --- | --- |
| `src/main.js` | Entry point; forces X11 mode on Linux |
| `src/app.js` | Windows, tray, settings, sign-in window |
| `src/updater.js` | GitHub Releases auto-update (AppImage + Windows) |
| `src/ems.js` | Reading live attendance and the gated action requests |
| `src/mock.js` | Demo data |
| `src/renderer/` | The island and the settings page |
| `scripts/make-icon.js` | Draws `build/icon.png` (`npm run icon`) |

How live data is read: the dashboard page is fetched to check the session and read the status badge and shift start; attendance itself arrives as JSON over the EMS's WebSocket, the same feed the dashboard uses.

### Building the installers

```bash
npm run dist
```

This builds for the system you are on and puts the files in `dist/`.

### Publishing a release

The workflow in `.github/workflows/release.yml` builds the Linux and Windows installers on GitHub and attaches them to a release when a version tag is pushed. Set `version` in `package.json`, commit, then:

```bash
git tag v0.1.3
```

```bash
git push origin main v0.1.3
```

The installer file names carry no version, so the download buttons above always fetch the newest release. The workflow also attaches `latest.yml` / `latest-linux.yml` (and blockmaps) so installed copies can auto-update. The text of the release page comes from `.github/release-notes.md`.
