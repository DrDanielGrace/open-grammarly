/**
 * MV3 service worker — hosts the Harper WASM engine and answers check
 * requests from content scripts and the popup. Zero network calls.
 */

import { checkTextDetailed } from "./lib/checker";
import { loadSettings, saveSettings, togglePausedHost } from "./lib/settings";
import type { DialectName } from "./lib/settings";

interface CheckMsg {
  type: "OG_CHECK";
  text: string;
}

interface SettingsMsg {
  type: "OG_GET_SETTINGS";
}

interface SaveMsg {
  type: "OG_SAVE_SETTINGS";
  patch: Record<string, unknown>;
}

interface PauseMsg {
  type: "OG_TOGGLE_PAUSE";
  host: string;
}

type OgMessage = CheckMsg | SettingsMsg | SaveMsg | PauseMsg;

interface CheckResponse {
  ok: boolean;
  issues?: unknown[];
  engine?: string;
  error?: string | null;
}

// Warm the WASM binary at install/startup so the first keystroke is fast.
chrome.runtime.onInstalled.addListener(() => {
  void checkTextDetailed("warm up text").catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  void checkTextDetailed("warm up text").catch(() => {});
});

chrome.runtime.onMessage.addListener(
  (msg: OgMessage, _sender, sendResponse): boolean | undefined => {
    if (!msg || typeof msg !== "object" || !("type" in msg)) return undefined;

    if (msg.type === "OG_CHECK" && typeof msg.text === "string") {
      void (async (): Promise<CheckResponse> => {
        const settings = await loadSettings();
        const res = await checkTextDetailed(msg.text, {
          dialect: settings.dialect as DialectName,
          dictionary: settings.dictionary,
        });
        return { ok: true, issues: res.issues, engine: res.engine, error: res.error };
      })()
        .then(sendResponse)
        .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
      return true; // async response
    }

    if (msg.type === "OG_GET_SETTINGS") {
      void loadSettings()
        .then((s) => sendResponse({ ok: true, settings: s }))
        .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
      return true;
    }

    if (msg.type === "OG_SAVE_SETTINGS") {
      void saveSettings(msg.patch)
        .then((s) => sendResponse({ ok: true, settings: s }))
        .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
      return true;
    }

    if (msg.type === "OG_TOGGLE_PAUSE" && typeof msg.host === "string") {
      void (async () => {
        const s = await loadSettings();
        return saveSettings({ pausedHosts: togglePausedHost(s.pausedHosts, msg.host) });
      })()
        .then((s) => sendResponse({ ok: true, settings: s }))
        .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
      return true;
    }

    if ((msg as { type?: string }).type === "OG_ENGINE_STATUS") {
      void checkTextDetailed("status")
        .then((res) => sendResponse({ ok: true, engine: res.engine, error: res.error }))
        .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
      return true;
    }

    return undefined;
  }
);

export {};
