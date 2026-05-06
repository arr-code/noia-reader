chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === "NOIA_CAPTURE") {
    const windowId = sender.tab && sender.tab.windowId;
    const opts = { format: "png" };
    const cb = (dataUrl) => {
      if (chrome.runtime.lastError) {
        sendResponse({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    };
    if (typeof windowId === "number") {
      chrome.tabs.captureVisibleTab(windowId, opts, cb);
    } else {
      chrome.tabs.captureVisibleTab(opts, cb);
    }
    return true;
  }
});
