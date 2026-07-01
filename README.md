# Safari Recent Tabs

Safari Recent Tabs is a Safari Web Extension prototype for switching tabs by most-recently-used order.

## What works

- Tracks up to five recently active tabs per Safari window.
- Shows recent tabs in the toolbar popup with title, domain, and favicon.
- Activates the selected recent tab.
- Provides a `show-recent-tabs` command that opens an in-page overlay chooser.

## Shortcut note

The in-page overlay listens for `Control+\`` on normal webpages. Safari rejects backtick as a declared WebExtension command shortcut, so the manifest intentionally does not ship a suggested shortcut. This means `Control+\`` cannot be captured while Safari focus is in the address bar, on the Start Page, or on a blank new tab unless a future native/global shortcut helper is added.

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

## Manual Safari testing checklist

Before testing the overlay, make sure Safari can run the local extension:

1. Run `./script/build_and_run.sh` from this repo.
2. Open `SafariRecentTabs/SafariRecentTabs.xcodeproj` in Xcode.
3. Build and run the `SafariRecentTabs` host app.
4. In Safari, enable unsigned/local extensions if needed:
   - Safari Settings > Advanced > enable the Develop menu.
   - Develop > Allow Unsigned Extensions.
   - Safari may require this again after Safari restarts.
5. In Safari Settings > Extensions, enable `Recent Tabs for Safari`.
6. Give the extension permission to run on the websites you will test. The shortcut is handled by the content script, so it only works on pages where Safari allows this extension to run.

Use normal web pages for full overlay testing. Safari internal pages, the Start Page, blank new tabs, extension settings pages, and pages where the extension is not allowed will not receive the content script shortcut. The content script now loads at `document_start`, so normal pages should catch `Control+\`` much earlier during page load.

To test the switcher behavior:

1. Open at least three normal web pages in the same Safari window.
2. Click through the tabs once so the extension has recent-tab order to track.
3. Click inside the page content, not the address bar.
4. Hold `Control` and press the physical backtick key, usually below `Escape`.
5. Keep holding `Control` and tap backtick again to cycle forward through recent tabs.
6. Hold `Shift` while tapping backtick to cycle backward.
7. Release `Control` to switch to the highlighted tab.
8. Press `Escape` while the overlay is open to cancel without switching.

Expected result: a centered Command-Tab-style strip appears with tab tiles. Each tile shows a favicon when Safari provides one, falls back to the page's declared icon or `/favicon.ico`, and otherwise leaves the visual area blank. The tab title should always appear below the visual area. The current tab appears first. The previous recent tab is highlighted first, so releasing `Control` switches to it immediately.

If it does not work:

- Refresh the test pages after enabling the extension so the content script is injected.
- Confirm the extension has permission on that site in Safari Settings > Extensions.
- Make sure page content has focus; `Control+\`` will not work while the address bar is focused.
- If you need `Control+\`` to work from the address bar or a blank new tab, the extension needs a native/global shortcut helper. Safari WebExtension content scripts cannot capture keys in browser chrome.
- If you just changed the extension files, rebuild and run the host app again from Xcode, then refresh existing Safari pages so the new content script is injected.
- Try a plain site like `https://example.com` to rule out site-specific restrictions.
- Check that you are testing multiple tabs in the same Safari window.
- Remember that real inactive-tab screenshots are not available in the current extension-only implementation, so favicon-or-blank tiles are expected.

## Overlay behavior

Using `Control+\`` opens a Command-Tab-style overlay on the current page. Hold `Control` and press backtick repeatedly to cycle in MRU order, then release `Control` to activate the highlighted tab. Press `Escape` to dismiss.
