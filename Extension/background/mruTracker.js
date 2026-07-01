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

    function getRecentTabIds({ windowId, currentTabId, includeCurrentTab = false } = {}) {
      const normalizedCurrentTabId = normalizeId(currentTabId);
      const tabIds = getTabIdsForWindow(windowId);
      if (normalizedCurrentTabId === null || !includeCurrentTab) {
        return tabIds
          .filter((tabId) => normalizedCurrentTabId === null || tabId !== normalizedCurrentTabId)
          .slice(0, limit);
      }

      const withoutCurrent = tabIds.filter((tabId) => tabId !== normalizedCurrentTabId);
      if (!tabIds.includes(normalizedCurrentTabId)) {
        return withoutCurrent.slice(0, limit);
      }

      return [normalizedCurrentTabId, ...withoutCurrent].slice(0, limit);
    }

    function getHostname(url) {
      try {
        return new URL(url).hostname.replace(/^www\./, "");
      } catch (_error) {
        return "";
      }
    }

    function getOriginFaviconUrl(url) {
      try {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
          return "";
        }

        return `${parsedUrl.origin}/favicon.ico`;
      } catch (_error) {
        return "";
      }
    }

    function getDisplayTitle(tab, metadata) {
      const title = typeof tab.title === "string" ? tab.title.trim() : "";
      if (title) {
        return title;
      }

      const metadataTitle = metadata && typeof metadata.title === "string" ? metadata.title.trim() : "";
      if (metadataTitle) {
        return metadataTitle;
      }

      return getHostname(tab.url) || "Untitled";
    }

    function getDisplayFaviconUrl(tab, metadata) {
      const tabIcon = typeof tab.favIconUrl === "string" ? tab.favIconUrl.trim() : "";
      if (tabIcon) {
        return tabIcon;
      }

      const metadataIcon = metadata && typeof metadata.favIconUrl === "string" ? metadata.favIconUrl.trim() : "";
      if (metadataIcon) {
        return metadataIcon;
      }

      return getOriginFaviconUrl(tab.url);
    }

    function snapshot() {
      const output = {};
      for (const [windowId, list] of tabsByWindow.entries()) {
        output[String(windowId)] = [...list];
      }

      return output;
    }

    function loadSnapshot(snapshotValue) {
      tabsByWindow.clear();
      if (!snapshotValue || typeof snapshotValue !== "object" || Array.isArray(snapshotValue)) {
        return;
      }

      for (const [windowIdValue, tabIds] of Object.entries(snapshotValue)) {
        const windowId = Number(windowIdValue);
        if (!Number.isInteger(windowId) || !Array.isArray(tabIds)) {
          continue;
        }

        const cleanTabIds = tabIds
          .filter((tabId) => Number.isInteger(tabId))
          .slice(0, limit);

        if (cleanTabIds.length > 0) {
          tabsByWindow.set(windowId, cleanTabIds);
        }
      }
    }

    async function hydrateRecentTabs({ windowId, currentTabId, includeCurrentTab = false, getTab, getMetadata }) {
      if (typeof getTab !== "function") {
        throw new TypeError("hydrateRecentTabs requires getTab");
      }

      const tabs = [];
      for (const tabId of getRecentTabIds({ windowId, currentTabId, includeCurrentTab })) {
        try {
          const tab = await getTab(tabId);
          if (tab && tab.id === tabId) {
            const metadata = typeof getMetadata === "function" ? getMetadata(tabId) : null;
            tabs.push({
              id: tab.id,
              windowId: tab.windowId,
              title: tab.title || "",
              displayTitle: getDisplayTitle(tab, metadata),
              url: tab.url || "",
              favIconUrl: getDisplayFaviconUrl(tab, metadata),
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
      hydrateRecentTabs,
      snapshot,
      loadSnapshot
    };
  }

  return { createMruTracker };
});
