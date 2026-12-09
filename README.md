# EMS Island

A small desktop app that docks a vertical "dynamic island" to the left or right edge of your screen, on top of every other window, and shows your attendance from the BNB Ops Hub (EMS): a status dot, progress toward your daily hours, and a live timer. Hover (or click) and it opens into a panel with your check-in time, breaks and the attendance buttons.

<p>
  <img src="docs/island-collapsed.png" alt="Collapsed island: status dot, vertical progress and hours worked" height="340" />
  <img src="docs/island-expanded.png" alt="Expanded island: timer, check-in time, break history and buttons" height="340" />
</p>

_Screenshots use the built-in demo data._

## Download

Get the file for your system from the [latest release](https://github.com/faizanali1106/ems-island/releases/latest). The repository is private, so you need to be signed in to GitHub with access to it.

| System | File | Install |
| --- | --- | --- |
| Linux (Ubuntu, Debian) | `EMS-Island-<version>-linux-amd64.deb` | `sudo apt install ./EMS-Island-*-linux-amd64.deb` |
| Linux (any distro) | `EMS-Island-<version>-linux-x86_64.AppImage` | `chmod +x EMS-Island-*.AppImage`, then run it. Needs FUSE 2 (`sudo apt install libfuse2` on Ubuntu) |
| macOS, Apple Silicon | `EMS-Island-<version>-mac-arm64.dmg` | Open the file, drag the app to Applications |
| macOS, Intel | `EMS-Island-<version>-mac-x64.dmg` | Open the file, drag the app to Applications |
| Windows | `EMS-Island-<version>-win-x64.exe` | Run the installer |

> Only the Linux build has been run so far: the packaged app that goes into the `.deb`, on Ubuntu with GNOME on Wayland. The AppImage, macOS and Windows builds come out of the same code and the release workflow, but nobody has tried them on a real machine yet.

### First launch

The builds are not signed with a paid developer certificate, so the system asks before running them the first time.

- **macOS:** open the app once, then go to System Settings → Privacy & Security and press **Open Anyway**. If macOS says the app is damaged, run `xattr -cr "/Applications/EMS Island.app"` in Terminal and open it again.
- **Windows:** on the SmartScreen dialog press **More info → Run anyway**.
- **Linux:** nothing to confirm. On GNOME the tray icon needs the AppIndicator extension, which Ubuntu ships switched on.

## Using it

1. Start **EMS Island**. A slim pill appears on the right edge of your main screen and an icon appears in the tray (menu bar on macOS).
2. Hover the pill and press **Sign in**. The EMS login page opens in the app's own window. Sign in there as usual; the window closes by itself.
3. The pill now follows your day: it ticks every second and checks with the EMS about once a minute.

When your EMS session expires the island shows **Sign in** again.

### Settings

Open them from the tray icon (**Settings…**) or from the sliders button in the panel.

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

To quit, use **Quit** in the tray menu.

## What the buttons do

The island is careful with anything that changes your attendance.

- **Check in, Start break, End break, Check out** open the EMS page so you finish the action there. The button label shows `↗` for this.
- **Check out** while the EMS has it locked (for example under the minimum hours) sends nothing and shows the EMS's own message.
- The app never works around an EMS rule. If the EMS wants a leave request or a daily report first, you get its message and the page.

Start break, End break and Check out can also be sent straight from the island. That is switched off by default and is turned on per action in the settings file:

- Linux: `~/.config/ems-island/settings.json`
- macOS: `~/Library/Application Support/ems-island/settings.json`
- Windows: `%APPDATA%\ems-island\settings.json`

```json
"directActions": { "startBreak": false, "endBreak": false, "checkOut": false }
```

With an action set to `true` the button asks for a second tap ("Tap to confirm") and then sends the request. These direct requests have not been tried against the real EMS yet, so switch them on one at a time and watch the EMS page the first time.

## Privacy

- Your password is typed into the EMS's own login page inside the app. The app never reads it, stores it or logs it.
- Only the EMS session cookie is kept, in the app's private browser profile inside the settings folder above.
- The app talks to `ems.bitandbytes.net` and nothing else.

## Development

Needs Node.js 22 or newer.

```bash
npm install
npm start
```

```bash
npm run start:mock
```

`start:mock` runs with demo data and never contacts the EMS. Use it for any work on the interface.

| Path | What is in it |
| --- | --- |
| `src/main.js` | Entry point; forces X11 mode on Linux |
| `src/app.js` | Windows, tray, settings, sign-in window |
| `src/ems.js` | Reading live attendance and the gated action requests |
| `src/mock.js` | Demo data |
| `src/renderer/` | The island and the settings page |
| `scripts/make-icon.js` | Draws `build/icon.png` (`npm run icon`) |

How live data is read: the dashboard page is fetched to check the session and read the status badge and shift start; attendance itself arrives as JSON over the EMS's WebSocket (`/ws/attendance-updates/`), the same feed the dashboard uses.

On Linux the app always runs in X11 mode (`--ozone-platform=x11`), because always-on-top is not reliable for native Wayland windows. If it is started without the flag it restarts itself with it.

### Building the installers

```bash
npm run dist
```

This builds for the system you are on and puts the files in `dist/`. A macOS build needs a Mac.

### Publishing a release

The workflow in `.github/workflows/release.yml` builds all three systems on GitHub and attaches the files to a release. It runs when a version tag is pushed:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Keep the tag in step with `version` in `package.json`, because the file names use that version.
