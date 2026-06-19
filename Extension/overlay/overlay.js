const extensionApi = typeof browser !== "undefined" ? browser : chrome;

let overlayRoot = null;
let selectedIndex = 0;
let recentTabs = [];
let keyHandler = null;
let keyUpHandler = null;
let cycleGestureActive = false;

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (_error) {
    return url || "";
  }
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
  await extensionApi.runtime.sendMessage({ type: "activateTab", tabId });
}

function createFavicon(tab) {
  if (!tab.favIconUrl) {
    const placeholder = document.createElement("span");
    placeholder.className = "safari-recent-tabs-favicon placeholder";
    return placeholder;
  }

  const image = document.createElement("img");
  image.className = "safari-recent-tabs-favicon";
  image.src = tab.favIconUrl;
  image.alt = "";
  return image;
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
    const text = document.createElement("span");
    const title = document.createElement("span");
    const url = document.createElement("span");

    button.type = "button";
    button.className = `safari-recent-tabs-item${index === selectedIndex ? " is-selected" : ""}`;
    button.addEventListener("click", () => activateTab(tab.id));

    text.className = "safari-recent-tabs-text";

    title.className = "safari-recent-tabs-line title";
    title.textContent = tab.title || getHostname(tab.url) || "Untitled";

    url.className = "safari-recent-tabs-line url";
    url.textContent = getHostname(tab.url);

    text.append(title, url);
    button.append(createFavicon(tab), text);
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

function showOverlay(tabs) {
  closeOverlay();

  recentTabs = Array.isArray(tabs) ? tabs : [];
  if (recentTabs.length === 0) {
    return;
  }

  selectedIndex = 0;

  const root = document.createElement("div");
  root.id = "safari-recent-tabs-overlay";
  root.innerHTML = `
    <section id="safari-recent-tabs-panel" role="dialog" aria-label="Recent tabs chooser">
      <header id="safari-recent-tabs-header">
        <strong id="safari-recent-tabs-title">Recent Tabs</strong>
        <span>Hold Ctrl and tap E to cycle | Release Ctrl to switch | Esc closes</span>
      </header>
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

    const key = event.key.toLowerCase();
    if (event.ctrlKey && key === "e") {
      event.preventDefault();
      cycleGestureActive = true;
      moveSelection(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveSelection(1);
      return;
    }

    if (event.key === "ArrowUp") {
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

    const shortcutIndex = Number.parseInt(event.key, 10) - 1;
    if (Number.isInteger(shortcutIndex) && shortcutIndex >= 0 && shortcutIndex < recentTabs.length) {
      event.preventDefault();
      activateTab(recentTabs[shortcutIndex].id);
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

extensionApi.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "showRecentTabsOverlay") {
    return;
  }

  cycleOrOpen(message.tabs);
});
