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
