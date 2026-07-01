const extensionApi = typeof browser !== "undefined" ? browser : chrome;

let overlayRoot = null;
let selectedIndex = 0;
let recentTabs = [];
let keyHandler = null;
let keyUpHandler = null;
let cycleGestureActive = false;
let openOverlayPromise = null;
let shortcutControlReleased = false;

function getDisplayTitle(tab) {
  const title = typeof tab.displayTitle === "string" ? tab.displayTitle.trim() : "";
  if (title) {
    return title;
  }

  const rawTitle = typeof tab.title === "string" ? tab.title.trim() : "";
  return rawTitle || "Untitled";
}

function getPageFaviconUrl() {
  const selectors = [
    'link[rel~="icon"][href]',
    'link[rel="shortcut icon"][href]',
    'link[rel="apple-touch-icon"][href]',
    'link[rel="apple-touch-icon-precomposed"][href]'
  ];

  for (const selector of selectors) {
    const iconElement = document.querySelector(selector);
    const href = iconElement && iconElement.getAttribute("href");
    if (href) {
      try {
        return new URL(href, window.location.href).href;
      } catch (_error) {
        return "";
      }
    }
  }

  try {
    const pageUrl = new URL(window.location.href);
    if (pageUrl.protocol === "http:" || pageUrl.protocol === "https:") {
      return `${pageUrl.origin}/favicon.ico`;
    }
  } catch (_error) {
    return "";
  }

  return "";
}

function reportPageMetadata() {
  sendRuntimeMessage({
    type: "rememberTabMetadata",
    metadata: {
      title: document.title || "",
      favIconUrl: getPageFaviconUrl()
    }
  }).catch(() => {});
}

function closeOverlay() {
  if (keyHandler) {
    document.removeEventListener("keydown", keyHandler, true);
    keyHandler = null;
  }
  if (keyUpHandler) {
    document.removeEventListener("keyup", keyUpHandler, true);
    keyUpHandler = null;
  }

  if (overlayRoot) {
    overlayRoot.remove();
    overlayRoot = null;
  }

  recentTabs = [];
  selectedIndex = 0;
  cycleGestureActive = false;
}

async function activateTab(tabId) {
  closeOverlay();
  await sendRuntimeMessage({ type: "activateTab", tabId });
}

async function openOverlayFromShortcut() {
  if (openOverlayPromise) {
    return openOverlayPromise;
  }

  openOverlayPromise = sendRuntimeMessage({ type: "getSwitcherTabs" })
    .then((response) => {
      const tabs = response && Array.isArray(response.tabs) ? response.tabs : [];
      if (!tabs.length) {
        return;
      }

      if (shortcutControlReleased) {
        activateTab(tabs[0].id);
      } else {
        showOverlay(tabs);
      }
    })
    .catch(() => {})
    .finally(() => {
      openOverlayPromise = null;
      shortcutControlReleased = false;
    });

  return openOverlayPromise;
}

function isCycleShortcut(event) {
  return event.ctrlKey && (event.key === "`" || event.code === "Backquote");
}

function sendRuntimeMessage(message) {
  if (typeof browser !== "undefined") {
    return extensionApi.runtime.sendMessage(message);
  }

  return new Promise((resolve, reject) => {
    extensionApi.runtime.sendMessage(message, (response) => {
      const runtimeError = extensionApi.runtime && extensionApi.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
      } else {
        resolve(response);
      }
    });
  });
}

function createTabVisual(tab) {
  const visual = document.createElement("span");
  visual.className = "safari-recent-tabs-visual";

  if (!tab.favIconUrl) {
    visual.classList.add("is-empty");
    return visual;
  }

  const image = document.createElement("img");
  image.className = "safari-recent-tabs-favicon";
  image.src = tab.favIconUrl;
  image.alt = "";
  image.addEventListener("error", () => {
    image.remove();
    visual.classList.add("is-empty");
  });
  visual.append(image);
  return visual;
}

function renderList() {
  const list = document.getElementById("safari-recent-tabs-list");
  if (!list) {
    return;
  }

  list.replaceChildren();

  recentTabs.forEach((tab, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const title = document.createElement("span");

    button.type = "button";
    button.className = `safari-recent-tabs-item${index === selectedIndex ? " is-selected" : ""}`;
    if (tab.active) {
      button.classList.add("is-current");
    }
    button.setAttribute("aria-label", getDisplayTitle(tab));
    button.addEventListener("click", () => activateTab(tab.id));

    title.className = "safari-recent-tabs-title";
    title.textContent = getDisplayTitle(tab);

    button.append(createTabVisual(tab), title);
    item.append(button);
    list.append(item);
  });
}

function moveSelection(delta) {
  if (!recentTabs.length) {
    return;
  }

  selectedIndex = (selectedIndex + delta + recentTabs.length) % recentTabs.length;
  renderList();
}

function getInitialSelectionIndex(tabs) {
  const inactiveIndex = tabs.findIndex((tab) => !tab.active);
  return inactiveIndex >= 0 ? inactiveIndex : 0;
}

function showOverlay(tabs) {
  closeOverlay();

  recentTabs = Array.isArray(tabs) ? tabs : [];
  if (recentTabs.length === 0) {
    return;
  }

  selectedIndex = getInitialSelectionIndex(recentTabs);
  cycleGestureActive = true;

  const root = document.createElement("div");
  root.id = "safari-recent-tabs-overlay";
  root.innerHTML = `
    <section id="safari-recent-tabs-panel" role="dialog" aria-label="Recent tabs chooser">
      <ol id="safari-recent-tabs-list"></ol>
    </section>
  `;

  root.addEventListener("click", (event) => {
    if (event.target === root) {
      closeOverlay();
    }
  });

  document.documentElement.append(root);
  overlayRoot = root;

  keyHandler = (event) => {
    if (!overlayRoot) {
      return;
    }

    if (isCycleShortcut(event)) {
      event.preventDefault();
      if (event.repeat) {
        return;
      }

      cycleGestureActive = true;
      moveSelection(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      moveSelection(1);
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      moveSelection(-1);
      return;
    }

    if (event.key === "Enter" && recentTabs[selectedIndex]) {
      event.preventDefault();
      activateTab(recentTabs[selectedIndex].id);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeOverlay();
      return;
    }

  };

  keyUpHandler = (event) => {
    if (!overlayRoot || !recentTabs[selectedIndex]) {
      return;
    }

    if (cycleGestureActive && event.key === "Control") {
      event.preventDefault();
      cycleGestureActive = false;
      activateTab(recentTabs[selectedIndex].id);
    }
  };

  document.addEventListener("keydown", keyHandler, true);
  document.addEventListener("keyup", keyUpHandler, true);
  renderList();
}

function cycleOrOpen(tabs) {
  const nextTabs = Array.isArray(tabs) ? tabs : [];
  if (!nextTabs.length) {
    return;
  }

  if (!overlayRoot) {
    showOverlay(nextTabs);
    return;
  }

  recentTabs = nextTabs;
  cycleGestureActive = true;
  moveSelection(1);
}

document.addEventListener(
  "keydown",
  (event) => {
    if (overlayRoot || !isCycleShortcut(event)) {
      return;
    }

    event.preventDefault();
    if (!event.repeat) {
      shortcutControlReleased = false;
      openOverlayFromShortcut();
    }
  },
  true
);

document.addEventListener(
  "keyup",
  (event) => {
    if (overlayRoot || !openOverlayPromise || event.key !== "Control") {
      return;
    }

    event.preventDefault();
    shortcutControlReleased = true;
  },
  true
);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", reportPageMetadata, { once: true });
} else {
  reportPageMetadata();
}

window.addEventListener("load", reportPageMetadata, { once: true });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    reportPageMetadata();
  }
});

extensionApi.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "showRecentTabsOverlay") {
    return;
  }

  cycleOrOpen(message.tabs);
});
