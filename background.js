// Pane Windows — service worker
// Opens the panes tab when the toolbar icon is clicked (or on first install).

const PANES_PAGE = 'main.html';

function openPanes() {
  chrome.tabs.create({ url: chrome.runtime.getURL(PANES_PAGE) });
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') openPanes();
});

chrome.action.onClicked.addListener(() => {
  openPanes();
});
