# Trattoria 57 app for the Android tablets

The live till, full screen, in its own app. The till page is loaded from the website, so every till change
reaches the tablets by itself. The app also updates itself (3am to 10am only) from the `app-latest` release,
which GitHub builds and tests from `main` (`.github/workflows/app-apk.yml`).

- Opens by itself after a restart, because it is the tablet's Home screen.
- Keeps the screen on.
- Locks the tablet to the till. Hold the top left corner for 5 seconds and enter the PIN for the tablet menu.
- Runs next to the T57 Printer app and doesn't touch it.

## Full lock (optional)
Android's normal screen pinning can still be undone by someone who holds the right buttons. The full lock can't.
It has to be switched on once from a computer, on a tablet with no accounts signed in (or freshly reset),
with USB debugging on:

    adb shell dpm set-device-owner uk.trattoria57.app/.AdminReceiver

Then restart the tablet. To undo it: tablet menu > Remove the full lock. If the PIN is lost on a fully locked
tablet, it needs a factory reset.
