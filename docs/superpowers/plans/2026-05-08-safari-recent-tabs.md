# Safari Recent Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Safari Web Extension prototype that tracks five most recently active tabs per window and lets the user pick/switch among them.

**Architecture:** The WebExtension source lives in `Extension/`. `mruTracker.js` is pure JavaScript with Node tests, while `background.js` adapts Safari/WebExtension tab events and messages to that tracker. The popup asks the background script for recent tab view models and activates the chosen tab.

**Tech Stack:** Safari Web Extensions manifest, JavaScript, HTML/CSS popup UI, Node's built-in `node:test`, and Apple's `safari-web-extension-converter` when available for generating the Xcode host project.

---

## File Structure

- `package.json`: local test scripts, no runtime dependencies.
- `Extension/manifest.json`: extension permissions, background scripts, action popup, and command declaration.
- `Extension/background/mruTracker.js`: pure MRU list state and tab hydration helpers.
- `Extension/background/background.js`: browser API integration for activation/removal/window events, commands, and popup messages.
- `Extension/popup/popup.html`: recent-tab picker markup.
- `Extension/popup/popup.css`: compact Safari-friendly picker styling.
- `Extension/popup/popup.js`: popup rendering, keyboard navigation, and selection messaging.
- `test/mruTracker.test.js`: behavior tests for activation ordering, truncation, removal, current-tab exclusion, and stale hydration.
- `README.md`: setup, testing, Safari conversion, and known shortcut limitations.
- `script/build_and_run.sh`: best-effort build helper that runs tests and invokes `safari-web-extension-converter` if available.
- `.codex/environments/environment.toml`: Codex Run button pointed at `script/build_and_run.sh`.

## Task 1: MRU Tracker

**Files:**
- Create: `package.json`
- Create: `Extension/background/mruTracker.js`
- Create: `test/mruTracker.test.js`

- [ ] **Step 1: Write the failing tracker tests**

Create `package.json`:

```json
{
  "name": "safari-recent-tabs",
  "version": "0.1.0",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "test": "node --test"
  }
}
```

Create `test/mruTracker.test.js`:

```javascript
const test = require("node:test");
const assert = require("node:assert/strict");
const { createMruTracker } = require("../Extension/background/mruTracker.js");

test("recordActivation keeps newest tab first, removes duplicates, and caps at five", () => {
  const tracker = createMruTracker({ limit: 5 });

  [11, 12, 13, 14, 15, 16, 14].forEach((tabId) => {
    tracker.recordActivation({ windowId: 1, tabId });
  });

  assert.deepEqual(tracker.getTabIdsForWindow(1), [14, 16, 15, 13, 12]);
});

test("removeTab deletes the tab from every window list", () => {
  const tracker = createMruTracker({ limit: 5 });

  tracker.recordActivation({ windowId: 1, tabId: 21 });
  tracker.recordActivation({ windowId: 1, tabId: 22 });
  tracker.recordActivation({ windowId: 2, tabId: 21 });
  tracker.removeTab(21);

  assert.deepEqual(tracker.getTabIdsForWindow(1), [22]);
  assert.deepEqual(tracker.getTabIdsForWindow(2), []);
});

test("getRecentTabIds excludes the current tab and respects the limit", () => {
  const tracker = createMruTracker({ limit: 5 });

  [31, 32, 33, 34, 35].forEach((tabId) => {
    tracker.recordActivation({ windowId: 1, tabId });
  });

  assert.deepEqual(tracker.getRecentTabIds({ windowId: 1, currentTabId: 35 }), [34, 33, 32, 31]);
});

test("hydrateRecentTabs drops stale tabs and preserves MRU order", async () => {
  const tracker = createMruTracker({ limit: 5 });

  [41, 42, 43].forEach((tabId) => {
    tracker.recordActivation({ windowId: 1, tabId });
  });

  const hydrated = await tracker.hydrateRecentTabs({
    windowId: 1,
    currentTabId: 43,
    getTab: async (tabId) => {
      if (tabId === 42) {
        throw new Error("No tab with id: 42");
      }

      return {
        id: tabId,
        windowId: 1,
        title: `Tab ${tabId}`,
        url: `https://example.com/${tabId}`,
        favIconUrl: "",
        active: false
      };
    }
  });

  assert.deepEqual(hydrated.map((tab) => tab.id), [41]);
  assert.deepEqual(tracker.getTabIdsForWindow(1), [43, 41]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`

Expected: FAIL because `Extension/background/mruTracker.js` does not exist.

- [ ] **Step 3: Implement the tracker**

Create `Extension/background/mruTracker.js`:

```javascript
(function exportMruTracker(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.SafariRecentTabs = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function buildExports() {
  function createMruTracker(options = {}) {
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 5;
    const tabsByWindow = new Map();

    function normalizeId(value) {
      return Number.isInteger(value) ? value : null;
    }

    function getList(windowId) {
      const normalizedWindowId = normalizeId(windowId);
      if (normalizedWindowId === null) {
        return [];
      }

      if (!tabsByWindow.has(normalizedWindowId)) {
        tabsByWindow.set(normalizedWindowId, []);
      }

      return tabsByWindow.get(normalizedWindowId);
    }

    function pruneWindow(windowId) {
      const list = getList(windowId);
      if (list.length === 0) {
        tabsByWindow.delete(windowId);
      }
    }

    function recordActivation({ windowId, tabId }) {
      const normalizedWindowId = normalizeId(windowId);
      const normalizedTabId = normalizeId(tabId);
      if (normalizedWindowId === null || normalizedTabId === null) {
        return;
      }

      const withoutTab = getList(normalizedWindowId).filter((candidateId) => candidateId !== normalizedTabId);
      tabsByWindow.set(normalizedWindowId, [normalizedTabId, ...withoutTab].slice(0, limit));
    }

    function removeTab(tabId) {
      const normalizedTabId = normalizeId(tabId);
      if (normalizedTabId === null) {
        return;
      }

      for (const [windowId, list] of tabsByWindow.entries()) {
        const nextList = list.filter((candidateId) => candidateId !== normalizedTabId);
        if (nextList.length === 0) {
          tabsByWindow.delete(windowId);
        } else {
          tabsByWindow.set(windowId, nextList);
        }
      }
    }

    function getTabIdsForWindow(windowId) {
      return [...getList(windowId)];
    }

    function getRecentTabIds({ windowId, currentTabId } = {}) {
      const normalizedCurrentTabId = normalizeId(currentTabId);
      return getTabIdsForWindow(windowId)
        .filter((tabId) => normalizedCurrentTabId === null || tabId !== normalizedCurrentTabId)
        .slice(0, limit);
    }

    async function hydrateRecentTabs({ windowId, currentTabId, getTab }) {
      if (typeof getTab !== "function") {
        throw new TypeError("hydrateRecentTabs requires getTab");
      }

      const tabs = [];
      for (const tabId of getRecentTabIds({ windowId, currentTabId })) {
        try {
          const tab = await getTab(tabId);
          if (tab && tab.id === tabId) {
            tabs.push({
              id: tab.id,
              windowId: tab.windowId,
              title: tab.title || "",
              url: tab.url || "",
              favIconUrl: tab.favIconUrl || "",
              active: Boolean(tab.active)
            });
          }
        } catch (_error) {
          removeTab(tabId);
        }
      }

      pruneWindow(windowId);
      return tabs.slice(0, limit);
    }

    return {
      recordActivation,
      removeTab,
      getTabIdsForWindow,
      getRecentTabIds,
      hydrateRecentTabs
    };
  }

  return { createMruTracker };
});
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`

Expected: PASS for all four tracker tests.

- [ ] **Step 5: Commit**

Run:

```bash
git add package.json Extension/background/mruTracker.js test/mruTracker.test.js
git commit -m "Add MRU tracker"
```

## Task 2: Extension Background Integration

**Files:**
- Create: `Extension/manifest.json`
- Create: `Extension/background/background.js`

- [ ] **Step 1: Create the manifest and background script**

Create `Extension/manifest.json`:

```json
{
  "manifest_version": 2,
  "name": "Recent Tabs for Safari",
  "version": "0.1.0",
  "description": "Switch Safari tabs by most-recently-used order.",
  "permissions": ["tabs"],
  "background": {
    "scripts": [
      "background/mruTracker.js",
      "background/background.js"
    ],
    "persistent": false
  },
  "browser_action": {
    "default_title": "Recent Tabs",
    "default_popup": "popup/popup.html"
  },
  "commands": {
    "show-recent-tabs": {
      "suggested_key": {
        "mac": "MacCtrl+`"
      },
      "description": "Show recent Safari tabs"
    }
  }
}
```

Create `Extension/background/background.js`:

```javascript
const extensionApi = typeof browser !== "undefined" ? browser : chrome;
const tracker = SafariRecentTabs.createMruTracker({ limit: 5 });

async function getActiveTab() {
  const tabs = await extensionApi.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function getRecentTabsForCurrentWindow() {
  const activeTab = await getActiveTab();
  if (!activeTab) {
    return [];
  }

  return tracker.hydrateRecentTabs({
    windowId: activeTab.windowId,
    currentTabId: activeTab.id,
    getTab: (tabId) => extensionApi.tabs.get(tabId)
  });
}

async function activateTab(tabId) {
  const tab = await extensionApi.tabs.get(tabId);
  await extensionApi.tabs.update(tabId, { active: true });

  if (Number.isInteger(tab.windowId)) {
    await extensionApi.windows.update(tab.windowId, { focused: true });
  }

  tracker.recordActivation({ windowId: tab.windowId, tabId });
}

extensionApi.tabs.onActivated.addListener((activeInfo) => {
  tracker.recordActivation({
    windowId: activeInfo.windowId,
    tabId: activeInfo.tabId
  });
});

extensionApi.tabs.onRemoved.addListener((tabId) => {
  tracker.removeTab(tabId);
});

extensionApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "getRecentTabs") {
    getRecentTabsForCurrentWindow()
      .then((tabs) => sendResponse({ tabs }))
      .catch((error) => sendResponse({ error: error.message, tabs: [] }));
    return true;
  }

  if (message.type === "activateTab") {
    activateTab(message.tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        tracker.removeTab(message.tabId);
        sendResponse({ ok: false, error: error.message });
      });
    return true;
  }

  return false;
});

if (extensionApi.commands && extensionApi.commands.onCommand) {
  extensionApi.commands.onCommand.addListener(async (command) => {
    if (command !== "show-recent-tabs") {
      return;
    }

    const tabs = await getRecentTabsForCurrentWindow();
    if (tabs[0]) {
      await activateTab(tabs[0].id);
    }
  });
}
```

- [ ] **Step 2: Run tracker tests after integration**

Run: `npm test`

Expected: PASS for all tracker tests.

- [ ] **Step 3: Commit**

Run:

```bash
git add Extension/manifest.json Extension/background/background.js
git commit -m "Add Safari extension background integration"
```

## Task 3: Recent Tabs Popup

**Files:**
- Create: `Extension/popup/popup.html`
- Create: `Extension/popup/popup.css`
- Create: `Extension/popup/popup.js`

- [ ] **Step 1: Create the popup UI**

Create `Extension/popup/popup.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Recent Tabs</title>
    <link rel="stylesheet" href="popup.css">
  </head>
  <body>
    <main class="picker" aria-label="Recent tabs">
      <div class="header">
        <strong>Recent Tabs</strong>
        <span>5 most recent</span>
      </div>
      <ol id="tabs" class="tabs" aria-live="polite"></ol>
      <p id="empty" class="empty" hidden>No recent tabs yet.</p>
    </main>
    <script src="popup.js"></script>
  </body>
</html>
```

Create `Extension/popup/popup.css`:

```css
:root {
  color-scheme: light dark;
  font: 13px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
}

body {
  margin: 0;
  min-width: 320px;
  color: CanvasText;
  background: Canvas;
}

.picker {
  padding: 10px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 16px;
  padding: 2px 4px 8px;
  color: CanvasText;
}

.header span {
  color: GrayText;
  font-size: 11px;
}

.tabs {
  list-style: none;
  margin: 0;
  padding: 0;
}

.tab {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 8px;
  width: 100%;
  border: 0;
  border-radius: 6px;
  padding: 7px;
  text-align: left;
  color: CanvasText;
  background: transparent;
  cursor: default;
}

.tab:focus,
.tab:hover,
.tab.is-selected {
  outline: none;
  background: SelectedItem;
  color: SelectedItemText;
}

.favicon {
  width: 16px;
  height: 16px;
  margin-top: 1px;
}

.favicon.placeholder {
  border-radius: 4px;
  background: color-mix(in srgb, CanvasText 18%, transparent);
}

.title,
.url {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title {
  font-weight: 600;
}

.url {
  margin-top: 2px;
  color: GrayText;
  font-size: 11px;
}

.tab:focus .url,
.tab:hover .url,
.tab.is-selected .url {
  color: SelectedItemText;
  opacity: 0.8;
}

.empty {
  margin: 6px 4px 2px;
  color: GrayText;
}
```

Create `Extension/popup/popup.js`:

```javascript
const extensionApi = typeof browser !== "undefined" ? browser : chrome;
const tabsElement = document.getElementById("tabs");
const emptyElement = document.getElementById("empty");
let selectedIndex = 0;
let recentTabs = [];

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (_error) {
    return url || "";
  }
}

function createFavicon(tab) {
  if (!tab.favIconUrl) {
    const placeholder = document.createElement("span");
    placeholder.className = "favicon placeholder";
    return placeholder;
  }

  const image = document.createElement("img");
  image.className = "favicon";
  image.src = tab.favIconUrl;
  image.alt = "";
  return image;
}

async function activateTab(tabId) {
  await extensionApi.runtime.sendMessage({ type: "activateTab", tabId });
  window.close();
}

function renderTabs() {
  tabsElement.replaceChildren();
  emptyElement.hidden = recentTabs.length > 0;

  recentTabs.forEach((tab, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const text = document.createElement("span");
    const title = document.createElement("span");
    const url = document.createElement("span");

    button.type = "button";
    button.className = `tab${index === selectedIndex ? " is-selected" : ""}`;
    button.addEventListener("click", () => activateTab(tab.id));

    title.className = "title";
    title.textContent = tab.title || getHostname(tab.url) || "Untitled";

    url.className = "url";
    url.textContent = getHostname(tab.url);

    text.append(title, url);
    button.append(createFavicon(tab), text);
    item.append(button);
    tabsElement.append(item);

    if (index === selectedIndex) {
      button.focus();
    }
  });
}

function moveSelection(delta) {
  if (recentTabs.length === 0) {
    return;
  }

  selectedIndex = (selectedIndex + delta + recentTabs.length) % recentTabs.length;
  renderTabs();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "Tab") {
    event.preventDefault();
    moveSelection(1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(-1);
  } else if (event.key === "Enter" && recentTabs[selectedIndex]) {
    event.preventDefault();
    activateTab(recentTabs[selectedIndex].id);
  } else if (event.key === "Escape") {
    window.close();
  }
});

extensionApi.runtime.sendMessage({ type: "getRecentTabs" }, (response) => {
  recentTabs = response && Array.isArray(response.tabs) ? response.tabs : [];
  selectedIndex = 0;
  renderTabs();
});
```

- [ ] **Step 2: Run tests after popup work**

Run: `npm test`

Expected: PASS for all tracker tests.

- [ ] **Step 3: Commit**

Run:

```bash
git add Extension/popup/popup.html Extension/popup/popup.css Extension/popup/popup.js
git commit -m "Add recent tabs popup"
```

## Task 4: Build Helper and Documentation

**Files:**
- Create: `README.md`
- Create: `script/build_and_run.sh`
- Create: `.codex/environments/environment.toml`

- [ ] **Step 1: Add build helper and README**

Create `README.md`:

```markdown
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
```

Create `script/build_and_run.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

npm test

if ! xcrun safari-web-extension-converter --help >/dev/null 2>&1; then
  echo "safari-web-extension-converter is not available. Install/open Xcode and enable Safari developer tools."
  exit 0
fi

xcrun safari-web-extension-converter \
  --project-location "$ROOT_DIR" \
  --app-name "SafariRecentTabs" \
  --bundle-identifier "dev.dhruvshetty.SafariRecentTabs" \
  --force \
  "$ROOT_DIR/Extension"

echo "Generated SafariRecentTabs Xcode project. Open it in Xcode to build and enable the extension."
```

Create `.codex/environments/environment.toml`:

```toml
[actions.Run]
command = "./script/build_and_run.sh"
```

- [ ] **Step 2: Make the script executable**

Run: `chmod +x script/build_and_run.sh`

Expected: command exits 0.

- [ ] **Step 3: Run the build helper**

Run: `./script/build_and_run.sh`

Expected: tests pass. If the Safari converter exists, an Xcode project is generated. If it does not exist, the script exits 0 after explaining the missing converter.

- [ ] **Step 4: Commit**

Run:

```bash
git add README.md script/build_and_run.sh .codex/environments/environment.toml
git commit -m "Add Safari build helper"
```

## Task 5: Final Verification

**Files:**
- Modify only if verification finds a concrete issue.

- [ ] **Step 1: Run all tests**

Run: `npm test`

Expected: PASS for all tracker tests.

- [ ] **Step 2: Inspect repository status**

Run: `git status --short`

Expected: clean working tree or only generated Safari/Xcode files if `safari-web-extension-converter` produced them and they were intentionally left uncommitted.

- [ ] **Step 3: Summarize manual Safari follow-up**

Report whether the converter ran and where the generated Xcode project lives. Remind the user that final shortcut validation must happen inside Safari after enabling the extension.

