# Safari Recent Tabs

Safari Recent Tabs is a Safari Web Extension prototype for switching tabs by most-recently-used order.

## What works

- Tracks up to five recently active tabs per Safari window.
- Shows recent tabs in the toolbar popup with title, domain, and favicon.
- Activates the selected recent tab.
- Provides a `show-recent-tabs` command that opens an in-page overlay chooser.

## Shortcut note

The extension ships with `Control+E` (`MacCtrl+E`) as the default command shortcut. Safari already uses `Control+Tab` for next tab and `Control+Shift+Tab` for previous tab, so those conflict with extension commands. If needed, open Safari extension settings and assign a nearby alternative like `Control+R` or `Control+Y`.

## Test

```bash
npm test
```

## Build for Safari

Run:

```bash
./script/build_and_run.sh
```

The script runs tests first. If `xcrun safari-web-extension-converter` is available, it generates or updates an Xcode project in `SafariRecentTabs/`. Open that project in Xcode, build the host app, and enable the extension in Safari.

## Overlay behavior

Using the command shortcut opens a chooser overlay on the current page. Hold `Control` and press `E` repeatedly to cycle in MRU order, then release `Control` to activate the highlighted tab. Press `Escape` to dismiss.
