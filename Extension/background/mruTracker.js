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
