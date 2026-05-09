const extensionApi = typeof browser !== "undefined" ? browser : chrome;
const tracker = SafariRecentTabs.createMruTracker({ limit: 5 });
const storageKey = "recentTabsByWindow";
let loadPromise = loadTrackerState();

function callApi(target, methodName, ...args) {
  return new Promise((resolve, reject) => {
    if (!target || typeof target[methodName] !== "function") {
      reject(new Error(`Missing extension API: ${methodName}`));
      return;
    }

    let settled = false;
    const callback = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      const runtimeError = extensionApi.runtime && extensionApi.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
      } else {
        resolve(result);
      }
    };

    try {
      const result = target[methodName](...args, callback);
      if (result && typeof result.then === "function") {
        result.then(resolve, reject);
      } else if (result !== undefined) {
        settled = true;
        resolve(result);
      }
    } catch (error) {
      reject(error);
    }
  });
}

async function loadTrackerState() {
  if (!extensionApi.storage || !extensionApi.storage.local) {
    return;
  }

  try {
    const stored = await callApi(extensionApi.storage.local, "get", storageKey);
    tracker.loadSnapshot(stored && stored[storageKey]);
  } catch (_error) {
    tracker.loadSnapshot(null);
  }
}

async function saveTrackerState() {
  if (!extensionApi.storage || !extensionApi.storage.local) {
    return;
  }

  await callApi(extensionApi.storage.local, "set", {
    [storageKey]: tracker.snapshot()
  });
}

async function withLoadedTracker() {
  await loadPromise;
}

async function getActiveTab() {
  const tabs = await callApi(extensionApi.tabs, "query", { active: true, currentWindow: true });
  return tabs[0] || null;
}

async function getRecentTabsForCurrentWindow() {
  await withLoadedTracker();
  const activeTab = await getActiveTab();
  if (!activeTab) {
    return [];
  }

  tracker.recordActivation({
    windowId: activeTab.windowId,
    tabId: activeTab.id
  });

  if (tracker.getRecentTabIds({ windowId: activeTab.windowId, currentTabId: activeTab.id }).length === 0) {
    await seedWindowFromOpenTabs(activeTab);
  }

  return tracker.hydrateRecentTabs({
    windowId: activeTab.windowId,
    currentTabId: activeTab.id,
    getTab: (tabId) => callApi(extensionApi.tabs, "get", tabId)
  });
}

async function activateTab(tabId) {
  await withLoadedTracker();
  const tab = await callApi(extensionApi.tabs, "get", tabId);
  await callApi(extensionApi.tabs, "update", tabId, { active: true });

  if (Number.isInteger(tab.windowId)) {
    await callApi(extensionApi.windows, "update", tab.windowId, { focused: true });
  }

  tracker.recordActivation({ windowId: tab.windowId, tabId });
  await saveTrackerState();
}

async function seedWindowFromOpenTabs(activeTab) {
  const tabs = await callApi(extensionApi.tabs, "query", { currentWindow: true });
  const inactiveTabs = tabs
    .filter((tab) => Number.isInteger(tab.id) && tab.id !== activeTab.id)
    .sort((left, right) => {
      const leftAccessed = Number.isFinite(left.lastAccessed) ? left.lastAccessed : 0;
      const rightAccessed = Number.isFinite(right.lastAccessed) ? right.lastAccessed : 0;
      if (leftAccessed !== rightAccessed) {
        return leftAccessed - rightAccessed;
      }

      return (right.index || 0) - (left.index || 0);
    });

  inactiveTabs.forEach((tab) => {
    tracker.recordActivation({
      windowId: activeTab.windowId,
      tabId: tab.id
    });
  });

  tracker.recordActivation({
    windowId: activeTab.windowId,
    tabId: activeTab.id
  });

  await saveTrackerState();
}

extensionApi.tabs.onActivated.addListener(async (activeInfo) => {
  await withLoadedTracker();
  tracker.recordActivation({
    windowId: activeInfo.windowId,
    tabId: activeInfo.tabId
  });
  await saveTrackerState();
});

extensionApi.tabs.onRemoved.addListener(async (tabId) => {
  await withLoadedTracker();
  tracker.removeTab(tabId);
  await saveTrackerState();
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
        saveTrackerState();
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
    if (!tabs[0]) {
      return;
    }

    const activeTab = await getActiveTab();
    if (!activeTab || !Number.isInteger(activeTab.id)) {
      await activateTab(tabs[0].id);
      return;
    }

    try {
      await callApi(extensionApi.tabs, "sendMessage", activeTab.id, {
        type: "showRecentTabsOverlay",
        tabs
      });
    } catch (_error) {
      await activateTab(tabs[0].id);
    }
  });
}
