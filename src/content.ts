/**
 * Content script — delegated focus/input listeners drive checks; all UI
 * renders inside a Shadow DOM overlay. No MutationObserver, no per-page CSS
 * coupling, zero network traffic.
 */

import type { Issue } from "./lib/checker";
import {
  applyAllEdits,
  applyEdit,
  getEditableText,
  isEditable,
  isTextField,
  type TextEdit,
} from "./lib/editor";
import {
  mountOverlay,
  measureTextareaRects,
  type Overlay,
  type UnderlineBar,
} from "./lib/overlay";
import { readability } from "./lib/readability";
import { isHostPaused, type Settings } from "./lib/settings";
import { mapOffsetToDomRange } from "./lib/editor";

const DEBOUNCE_MS = 450;
const MIN_TEXT_LEN = 3;
const MAX_TEXT_LEN = 50_000;
const SKIP_INPUT_TYPES = new Set([
  "password", "hidden", "checkbox", "radio", "submit", "button",
  "file", "image", "reset", "color", "range", "search", "number",
  "date", "time", "datetime-local", "month", "week", "email", "tel", "url",
]);

let overlay: Overlay | null = null;
let settings: Settings | null = null;
let activeEl: Element | null = null;
let activeIssues: Issue[] = [];
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let sessionIgnored = new Set<string>();
let paused = false;

function send<T>(msg: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(msg, (resp: T & { ok?: boolean; error?: string }) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(resp);
      });
    } catch (e) {
      reject(e);
    }
  });
}

function getOverlay(): Overlay {
  if (!overlay || !overlay.host.isConnected) {
    overlay = mountOverlay(document);
  }
  return overlay;
}

function shouldSkip(el: Element): boolean {
  if (!isEditable(el)) return true;
  if (el instanceof HTMLInputElement) {
    const t = (el.type || "text").toLowerCase();
    if (SKIP_INPUT_TYPES.has(t)) return true;
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return true;
  }
  return false;
}

function issueRects(el: Element, issue: Issue): DOMRect[] {
  try {
    if (isTextField(el)) {
      const box = el.getBoundingClientRect();
      return measureTextareaRects(el, issue.offset, issue.length)
        .filter((r) => r.width > 0 && r.height > 0)
        .map(
          (r) =>
            new DOMRect(
              Math.max(r.x, box.x),
              Math.max(r.y, box.y),
              Math.min(r.width, Math.max(0, box.right - Math.max(r.x, box.x))),
              r.height
            )
        )
        .filter((r) => r.width > 0 && r.y < box.bottom);
    }
    const mapped = mapOffsetToDomRange(el, issue.offset, issue.length);
    if (!mapped) return [];
    return Array.from(mapped.range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0
    );
  } catch {
    return [];
  }
}

function render(): void {
  if (!activeEl || !document.contains(activeEl)) return;
  const ov = getOverlay();
  const bars: UnderlineBar[] = [];
  activeIssues.forEach((issue, i) => {
    for (const r of issueRects(activeEl!, issue)) {
      bars.push({
        x: r.x,
        y: r.bottom - 1,
        w: r.width,
        h: 2.5,
        kind: issue.kind,
        issueIndex: i,
      });
    }
  });
  ov.renderUnderlines(bars, (idx) => openPopoverForIssue(idx));
  ov.showPill(activeEl.getBoundingClientRect(), activeIssues.length, () =>
    openPopoverForIssue(activeIssues.length ? 0 : -1)
  );
}

async function runCheck(el: Element): Promise<void> {
  const text = getEditableText(el);
  if (text.trim().length < MIN_TEXT_LEN || text.length > MAX_TEXT_LEN) {
    activeIssues = [];
    render();
    return;
  }
  try {
    const resp = await send<{ ok: boolean; issues?: Issue[] }>({
      type: "OG_CHECK",
      text,
    });
    if (el !== activeEl) return; // stale response
    const issues = resp?.issues ?? [];
    activeIssues = issues.filter(
      (i) => !sessionIgnored.has(i.excerpt.trim().toLowerCase())
    );
  } catch {
    return; // worker unavailable — stay silent
  }
  render();
}

function schedule(el: Element, delay = DEBOUNCE_MS): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => void runCheck(el), delay);
}

async function openPopoverForIssue(idx: number): Promise<void> {
  if (!activeEl) return;
  const ov = getOverlay();
  const elRect = activeEl.getBoundingClientRect();

  const issue: Issue = activeIssues[idx] ?? {
    offset: 0,
    length: 0,
    message: activeIssues.length
      ? `${activeIssues.length} issue(s) found`
      : "No issues — looks clean.",
    kind: "status",
    suggestions: [],
    excerpt: "",
  };

  const anchor = idx >= 0 ? (issueRects(activeEl, issue)[0] ?? elRect) : elRect;
  const stats = readability(getEditableText(activeEl));

  ov.showPopover(anchor, {
    issue,
    stats,
    onFix: (iss, replacement) => {
      applyEdit(activeEl!, iss.offset, iss.length, replacement);
      ov.hidePopover();
      schedule(activeEl!, 200);
    },
    onFixAll: () => {
      const edits: TextEdit[] = activeIssues
        .filter((i) => i.suggestions.length)
        .map((i) => ({
          offset: i.offset,
          length: i.length,
          replacement: i.suggestions[0],
        }));
      applyAllEdits(activeEl!, edits);
      ov.hidePopover();
      schedule(activeEl!, 200);
    },
    onAddToDictionary: (word) => {
      if (!word) return;
      sessionIgnored.add(word.toLowerCase());
      void send({
        type: "OG_SAVE_SETTINGS",
        patch: { dictionary: [...(settings?.dictionary ?? []), word] },
      }).then((r) => {
        const s = (r as { settings?: Settings })?.settings;
        if (s) settings = s;
      });
      ov.hidePopover();
      schedule(activeEl!, 200);
    },
    onIgnore: (iss) => {
      sessionIgnored.add(iss.excerpt.trim().toLowerCase());
      activeIssues = activeIssues.filter((i) => i !== iss);
      ov.hidePopover();
      render();
    },
    onPauseSite: () => {
      void send({ type: "OG_TOGGLE_PAUSE", host: window.location.hostname }).then(
        (r) => {
          const s = (r as { settings?: Settings })?.settings;
          if (s) {
            settings = s;
            paused = isHostPaused(s.pausedHosts, window.location.hostname);
          }
        }
      );
      ov.hidePopover();
      const o = getOverlay();
      o.hidePill();
      o.clearUnderlines();
    },
  });
}

// ---------- wiring ----------

async function init(): Promise<void> {
  try {
    const resp = await send<{ ok: boolean; settings?: Settings }>({
      type: "OG_GET_SETTINGS",
    });
    settings = resp?.settings ?? null;
  } catch {
    settings = null;
  }
  paused =
    !settings?.enabled ||
    isHostPaused(settings?.pausedHosts ?? [], window.location.hostname);
  if (paused) return;

  document.addEventListener(
    "focusin",
    (ev) => {
      const el = ev.target;
      if (!(el instanceof Element) || shouldSkip(el)) return;
      activeEl = el;
      getOverlay().hidePopover();
      schedule(el, 250);
    },
    true
  );

  document.addEventListener(
    "input",
    (ev) => {
      const el = ev.target;
      if (!(el instanceof Element) || el !== activeEl || shouldSkip(el)) return;
      schedule(el);
    },
    true
  );

  document.addEventListener(
    "focusout",
    (ev) => {
      if (ev.target === activeEl) {
        // Keep the pill briefly so users can still click it
        setTimeout(() => {
          if (document.activeElement !== activeEl && !getOverlay().popoverOpen) {
            getOverlay().hidePill();
          }
        }, 400);
      }
    },
    true
  );

  // Reposition underlines on scroll/resize (bars are viewport-anchored)
  const sync = () => {
    if (activeEl && document.contains(activeEl)) render();
  };
  window.addEventListener("scroll", sync, { capture: true, passive: true });
  window.addEventListener("resize", sync, { passive: true });

  // Clicking elsewhere closes the popover
  document.addEventListener(
    "mousedown",
    (ev) => {
      const ov = getOverlay();
      if (ov.popoverOpen && ev.target !== ov.host && !ov.host.contains(ev.target as Node)) {
        ov.hidePopover();
      }
    },
    true
  );
}

void init();

export {};
