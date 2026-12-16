/** Popup — site pause toggle, dialect picker, personal dictionary UI. */

import {
  DIALECTS,
  isHostPaused,
  normalizeDialect,
  addDictionaryWord,
  removeDictionaryWord,
  type Settings,
} from "./lib/settings";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const hostEl = $("site-host");
const pauseBtn = $("pause-btn") as HTMLButtonElement;
const dialectSel = $("dialect") as HTMLSelectElement;
const dictList = $("dict-list");
const dictInput = $("dict-input") as HTMLInputElement;
const dictAdd = $("dict-add") as HTMLButtonElement;
const engineEl = $("engine");

let settings: Settings | null = null;
let hostname = "";

function send<T>(msg: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (resp: T) => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve(resp);
    });
  });
}

async function loadHost(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    hostname = tab?.url ? new URL(tab.url).hostname : "";
  } catch {
    hostname = "";
  }
  hostEl.textContent = hostname || "(this page)";
}

function renderPause(): void {
  if (!settings) return;
  const paused = isHostPaused(settings.pausedHosts, hostname);
  pauseBtn.textContent = paused ? "Resume on this site" : "Pause on this site";
  pauseBtn.className = paused ? "btn" : "btn primary";
}

function renderDict(): void {
  dictList.innerHTML = "";
  const words = settings?.dictionary ?? [];
  if (!words.length) {
    const empty = document.createElement("div");
    empty.className = "dict-empty";
    empty.textContent = "No words yet";
    dictList.appendChild(empty);
    return;
  }
  for (const w of words) {
    const row = document.createElement("div");
    row.className = "dict-item";
    const span = document.createElement("span");
    span.textContent = w;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "x";
    del.setAttribute("aria-label", `Remove ${w}`);
    del.addEventListener("click", () => void removeWord(w));
    row.append(span, del);
    dictList.appendChild(row);
  }
}

async function refresh(): Promise<void> {
  try {
    const resp = await send<{ ok: boolean; settings?: Settings }>({
      type: "OG_GET_SETTINGS",
    });
    settings = resp?.settings ?? null;
  } catch {
    settings = null;
  }
  renderPause();
  renderDict();
  if (settings) dialectSel.value = settings.dialect;
}

async function removeWord(w: string): Promise<void> {
  if (!settings) return;
  const resp = await send<{ ok: boolean; settings?: Settings }>({
    type: "OG_SAVE_SETTINGS",
    patch: { dictionary: removeDictionaryWord(settings.dictionary, w) },
  });
  if (resp?.settings) settings = resp.settings;
  renderDict();
}

async function addWord(): Promise<void> {
  const w = dictInput.value.trim();
  if (!w || !settings) return;
  const resp = await send<{ ok: boolean; settings?: Settings }>({
    type: "OG_SAVE_SETTINGS",
    patch: { dictionary: addDictionaryWord(settings.dictionary, w) },
  });
  if (resp?.settings) settings = resp.settings;
  dictInput.value = "";
  renderDict();
}

async function init(): Promise<void> {
  for (const d of DIALECTS) {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    dialectSel.appendChild(opt);
  }

  await loadHost();
  await refresh();

  pauseBtn.addEventListener("click", async () => {
    if (!hostname) return;
    const resp = await send<{ ok: boolean; settings?: Settings }>({
      type: "OG_TOGGLE_PAUSE",
      host: hostname,
    });
    if (resp?.settings) settings = resp.settings;
    renderPause();
  });

  dialectSel.addEventListener("change", async () => {
    const resp = await send<{ ok: boolean; settings?: Settings }>({
      type: "OG_SAVE_SETTINGS",
      patch: { dialect: normalizeDialect(dialectSel.value) },
    });
    if (resp?.settings) settings = resp.settings;
  });

  dictAdd.addEventListener("click", () => void addWord());
  dictInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void addWord();
  });

  // Engine status — service worker reports "harper" or "fallback"
  try {
    const resp = await send<{ ok: boolean; engine?: string }>({
      type: "OG_ENGINE_STATUS",
    });
    const engine = resp?.engine ?? "fallback";
    engineEl.textContent = engine === "harper" ? "Harper WASM" : "Fallback";
    engineEl.className = `engine ${engine === "harper" ? "harper" : "fallback"}`;
  } catch {
    engineEl.textContent = "Fallback";
    engineEl.className = "engine fallback";
  }
}

void init();

export {};
