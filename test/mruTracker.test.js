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
