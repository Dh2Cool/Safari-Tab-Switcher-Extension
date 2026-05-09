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
