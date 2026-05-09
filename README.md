# Safari Recent Tabs

Safari Recent Tabs is a Safari Web Extension prototype for switching tabs by most-recently-used order.

## What works

- Tracks up to five recently active tabs per Safari window.
- Shows recent tabs in the toolbar popup with title, domain, and favicon.
- Activates the selected recent tab.
- Provides a `show-recent-tabs` command that switches to the previous MRU tab.

## Shortcut note

The intended shortcut is Control-Backtick on macOS, declared as `MacCtrl+\`` in the manifest. Safari may reject or ignore some shortcuts that conflict with browser/system behavior. If that happens, open Safari extension settings and assign a compatible shortcut.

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

## Current limitation

Version 1 uses Safari Web Extension UI instead of a true Command-Tab-style overlay. If the popup feels too constrained, the next version should add a native macOS helper app for a floating overlay.
