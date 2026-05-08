# Safari Recent Tabs Design

## Goal

Build a Safari Web Extension that lets the user switch tabs by most-recently-used order instead of physical tab order. The first version should keep the five most recently used tabs per Safari window and expose them through a keyboard-driven extension UI.

The target feel is inspired by macOS Command-Tab: the user invokes a shortcut, sees recent items in order, and chooses the tab they want. Version 1 will use Safari Web Extension capabilities first. A native macOS overlay helper is reserved for a later version if the extension UI feels too constrained.

## Scope

Version 1 includes:

- A Safari Web Extension packaged in a minimal macOS host app.
- A background script that tracks up to five recently active tabs per Safari window.
- A keyboard command with `MacCtrl+\`` as the preferred shortcut, plus fallback/configurability through Safari extension settings if Safari rejects or overrides the binding.
- A lightweight extension UI that displays the five most recent tabs in order.
- Switching to a selected recent tab through the WebExtensions tabs API.

Version 1 does not include:

- A global Command-Tab-style overlay drawn above Safari chrome.
- Native Accessibility or Input Monitoring hooks.
- Cross-browser support beyond what falls out naturally from standard WebExtension APIs.
- Long-term history beyond the five-tab MRU list.

## User Experience

The extension tracks tab focus passively while Safari is running. When the user activates the shortcut, the extension opens its recent-tabs UI. The UI shows up to five entries for the active Safari window, ordered from most recent to least recent. The current tab is excluded from the selectable list when possible, so the first highlighted item is the previous tab.

Each entry should show enough information to recognize the tab quickly:

- page title when available
- domain or URL fallback
- favicon when available

Selecting an entry activates that tab. The MRU list then updates so the newly selected tab becomes the current tab and the previous current tab becomes the next recent item.

## Architecture

The project will use Xcode's Safari Web Extension app structure:

- macOS host app: minimal SwiftUI shell for enabling/opening the Safari extension.
- Safari extension manifest: declares permissions, background script, action UI, and keyboard command.
- background script: owns MRU tracking, tab/window event listeners, command handling, and tab activation.
- popup UI: renders the recent-tab list and sends selection messages to the background script.

The extension should keep the tracking logic separate from the UI rendering logic. The MRU tracker should expose simple operations: record activation, remove closed tabs, get recent tabs for a window, and activate a recent tab.

## Data Model

The background script keeps an in-memory map keyed by Safari window ID:

```text
windowId -> [tabId, tabId, tabId, tabId, tabId]
```

When a tab becomes active, its ID moves to the front of that window's list. Duplicate tab IDs are removed. Lists are truncated to five entries. When a tab closes, the tab ID is removed from all lists.

For rendering, the popup asks the background script for hydrated tab records. The background script queries current tab metadata and returns a compact view model:

```text
id, windowId, title, url, favIconUrl, active
```

The UI can derive the domain from `url` if the title is missing or ambiguous.

## Shortcut Behavior

The preferred shortcut is the physical Control key plus backtick, represented as `MacCtrl+\`` in the WebExtension command manifest if Safari accepts that syntax. If Safari rejects the key or does not dispatch it reliably, the extension will ship with a compatible fallback command and document that the user can adjust the shortcut in Safari extension settings.

The command should open or focus the extension UI for selection. If Safari command events are too limited for a picker workflow, the fallback behavior is to immediately switch to the previous MRU tab and expose the five-tab picker through the toolbar popup.

## Error Handling

The extension should tolerate missing or stale tab IDs because tabs can close, move, or become inaccessible between events. Before rendering or activating, it should verify tabs through the tabs API and prune stale IDs.

If there are no recent tabs for the active window, the UI should show an empty state with a short message. If activation fails, the extension should remove that stale tab from the MRU list and leave the current tab unchanged.

## Testing

Manual testing should cover:

- switching between at least six tabs and confirming only five recent candidates are shown
- repeated shortcut use rotating through MRU order
- closing tabs and confirming stale entries disappear
- multiple Safari windows keeping separate MRU lists
- fallback behavior if `MacCtrl+\`` is unavailable

Automated tests can cover the MRU tracker as plain JavaScript: activation ordering, deduplication, list truncation, tab removal, and hydration filtering.

## Later Native Option

If the Safari extension UI is not satisfying, version 2 can add a native macOS helper. The helper would draw a true floating overlay similar to Command-Tab and coordinate with Safari through extension/native messaging or AppleScript/Safari automation. That path likely requires additional permissions and should remain separate from the first implementation.
