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

test("getRecentTabIds can put the current tab first for switcher overlays", () => {
  const tracker = createMruTracker({ limit: 5 });

  [301, 302, 303, 304].forEach((tabId) => {
    tracker.recordActivation({ windowId: 1, tabId });
  });

  assert.deepEqual(
    tracker.getRecentTabIds({ windowId: 1, currentTabId: 304, includeCurrentTab: true }),
    [304, 303, 302, 301]
  );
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

test("hydrateRecentTabs provides a display title fallback for overlay tiles", async () => {
  const tracker = createMruTracker({ limit: 5 });
  tracker.recordActivation({ windowId: 1, tabId: 101 });
  tracker.recordActivation({ windowId: 1, tabId: 102 });
  tracker.recordActivation({ windowId: 1, tabId: 103 });

  const hydrated = await tracker.hydrateRecentTabs({
    windowId: 1,
    currentTabId: 103,
    getTab: async (tabId) => {
      const tabs = {
        101: {
          id: 101,
          windowId: 1,
          title: "",
          url: "https://example.com/article",
          favIconUrl: "",
          active: false
        },
        102: {
          id: 102,
          windowId: 1,
          title: "",
          url: "",
          favIconUrl: "",
          active: false
        }
      };

      return tabs[tabId];
    }
  });

  assert.deepEqual(hydrated.map((tab) => tab.displayTitle), ["Untitled", "example.com"]);
});

test("hydrateRecentTabs uses page metadata and favicon fallback for overlay tiles", async () => {
  const tracker = createMruTracker({ limit: 5 });
  tracker.recordActivation({ windowId: 1, tabId: 201 });
  tracker.recordActivation({ windowId: 1, tabId: 202 });
  tracker.recordActivation({ windowId: 1, tabId: 203 });

  const hydrated = await tracker.hydrateRecentTabs({
    windowId: 1,
    currentTabId: 203,
    getMetadata: (tabId) => ({
      201: {
        title: "Metadata title",
        favIconUrl: "https://example.com/custom-icon.png"
      }
    })[tabId],
    getTab: async (tabId) => ({
      id: tabId,
      windowId: 1,
      title: "",
      url: tabId === 201 ? "https://example.com/path" : "https://fallback.test/page",
      favIconUrl: "",
      active: false
    })
  });

  assert.equal(hydrated[0].displayTitle, "fallback.test");
  assert.equal(hydrated[0].favIconUrl, "https://fallback.test/favicon.ico");
  assert.equal(hydrated[1].displayTitle, "Metadata title");
  assert.equal(hydrated[1].favIconUrl, "https://example.com/custom-icon.png");
});

test("snapshot and loadSnapshot round-trip tracked windows", () => {
  const tracker = createMruTracker({ limit: 5 });
  tracker.recordActivation({ windowId: 1, tabId: 51 });
  tracker.recordActivation({ windowId: 1, tabId: 52 });
  tracker.recordActivation({ windowId: 2, tabId: 61 });

  const restored = createMruTracker({ limit: 5 });
  restored.loadSnapshot(tracker.snapshot());

  assert.deepEqual(restored.getTabIdsForWindow(1), [52, 51]);
  assert.deepEqual(restored.getTabIdsForWindow(2), [61]);
});

test("loadSnapshot ignores invalid values and caps restored lists", () => {
  const tracker = createMruTracker({ limit: 3 });

  tracker.loadSnapshot({
    "1": [71, "bad", 72, 73, 74],
    nope: [81],
    "2": "bad"
  });

  assert.deepEqual(tracker.getTabIdsForWindow(1), [71, 72, 73]);
  assert.deepEqual(tracker.getTabIdsForWindow(2), []);
});
