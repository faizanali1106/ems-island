<p align="center">
  <img src="assets/icon.png" width="104" alt="" />
</p>

<h1 align="center">EMS Island</h1>

<p align="center">
  <strong>Your attendance, docked to the edge of your screen.</strong><br />
  A small desktop app for Windows, macOS and Linux that shows your working day from the BNB Ops Hub.
</p>

<p align="center">
  <img src="assets/preview.png" width="780" alt="EMS Island: a slim pill with a status dot, progress bar and hours worked, and the panel it opens into with a live timer, check-in time, break history and attendance buttons" />
</p>

<p align="center"><sub>Left: idle. Right: on hover. Shown with demo data.</sub></p>

## Download

<p align="center">
  <a href="https://github.com/faizanali1106/ems-island-app/releases/latest/download/EMS-Island-win-x64.exe"><img src="assets/download-windows.svg" height="52" alt="Download for Windows (.exe)" /></a>
  &nbsp;
  <a href="https://github.com/faizanali1106/ems-island-app/releases/latest/download/EMS-Island-mac-arm64.dmg"><img src="assets/download-mac-arm64.svg" height="52" alt="Download for Mac, Apple Silicon (.dmg)" /></a>
  &nbsp;
  <a href="https://github.com/faizanali1106/ems-island-app/releases/latest/download/EMS-Island-linux-amd64.deb"><img src="assets/download-linux-deb.svg" height="52" alt="Download for Linux, Ubuntu and Debian (.deb)" /></a>
</p>

<p align="center">
  <a href="https://github.com/faizanali1106/ems-island-app/releases/latest/download/EMS-Island-mac-x64.dmg"><img src="assets/download-mac-x64.svg" height="52" alt="Download for Intel Mac (.dmg)" /></a>
  &nbsp;
  <a href="https://github.com/faizanali1106/ems-island-app/releases/latest/download/EMS-Island-linux-x86_64.AppImage"><img src="assets/download-linux-appimage.svg" height="52" alt="Linux AppImage for other distros" /></a>
</p>

| Your computer | Use |
| --- | --- |
| Windows 10 or 11 | **Download for Windows** |
| Mac with an Apple chip (M1 or newer) | **Download for Mac** |
| Mac with an Intel processor | **Download for Intel Mac** |
| Ubuntu or Debian | **Download for Linux** |
| Any other Linux | **Linux AppImage** |

Not sure which Mac you have? Apple menu → **About This Mac**: it says either "Chip" (Apple) or "Processor" (Intel).

You need a Bit and Bytes EMS account to sign in. Older versions are on the [releases page](https://github.com/faizanali1106/ems-island-app/releases).

> This is an early version. It has been run on Ubuntu; the Windows and macOS builds are new, so tell Faizan if something is off.

## What it does

- **Always in view.** A slim pill sits on the left or right edge of your screen, above every other window. A dot shows whether you are working or on break, and a bar fills as your day goes.
- **Details on hover.** Live timer, check-in time, shift start, break total and break history.
- **Attendance buttons.** Check in, Start break, End break and Check out take you to the EMS to finish the action there.
- **Yours to place.** Pick the edge, the screen, the position and how see-through it is from the tray icon. It can start when you log in.

## Install

The app is not signed with a paid developer certificate, so your system asks once before running it.

<details>
<summary><strong>Windows</strong></summary>

1. Run the downloaded installer.
2. If Windows shows "Windows protected your PC", press **More info**, then **Run anyway**.
3. The pill appears on the right edge of your screen and an icon appears in the system tray.

</details>

<details>
<summary><strong>macOS</strong></summary>

1. Open the `.dmg` and drag **EMS Island** to Applications.
2. Open it once. macOS will refuse; go to **System Settings → Privacy & Security** and press **Open Anyway**.
3. If macOS says the app is damaged, run this in Terminal and open it again:

   ```bash
   xattr -cr "/Applications/EMS Island.app"
   ```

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

On GNOME the tray icon needs the AppIndicator extension, which Ubuntu ships switched on.

</details>

## Getting started

1. Hover the pill and press **Sign in**.
2. The EMS login page opens in the app's own window. Sign in there as usual; the window closes by itself.
3. The pill now follows your day. Settings and **Quit** are in the tray icon's menu.

## Privacy

- Your password is typed into the EMS's own login page. The app never reads or stores it.
- Only your EMS session is kept, on your own computer.
- The app talks to the EMS and nothing else.

---

<p align="center"><sub>Made by Faizan Ali for the Bit and Bytes team. This page only hosts the downloads; the source code is kept private.</sub></p>
