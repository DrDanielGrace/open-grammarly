import { checkTextDetailed } from "./checker.js";

// Warm up Harper at install so the first check isn't paying WASM compile cost.
chrome.runtime.onInstalled.addListener(() => {
  checkTextDetailed("warming up").catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "OG_CHECK" && typeof msg.text === "string") {
    checkTextDetailed(msg.text)
      .then(({ issues, engine, error }) => sendResponse({ ok: true, issues, engine, error: error || null }))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true; // async response
  }
});
