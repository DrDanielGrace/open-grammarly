/**
 * Live sandbox for the Open Grammarly 2.0 showcase site.
 * Runs the real Harper WASM engine in the visitor's browser —
 * same checkTextDetailed/readability/applyEdit pipeline as the extension.
 */

import { checkTextDetailed } from "../src/lib/checker";
import type { Issue } from "../src/lib/checker";
import { readability } from "../src/lib/readability";
import { applyEdit } from "../src/lib/editor";
import type { DialectName } from "../src/lib/settings";

const SUN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function wireChrome() {
  const themeBtn = document.getElementById("theme-btn") as HTMLButtonElement;
  const menu = document.getElementById("universe-menu") as HTMLElement;
  const menuBtn = document.getElementById("universe-btn") as HTMLButtonElement;
  const paint = () => {
    themeBtn.innerHTML = document.documentElement.dataset.theme === "light" ? MOON_SVG : SUN_SVG;
  };
  paint();
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("cg-theme", next);
      const host = location.hostname;
      const domain = host === "creativegrace.tech" || host.endsWith(".creativegrace.tech")
        ? "; Domain=.creativegrace.tech; Secure" : "";
      document.cookie = `cg-theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax${domain}`;
    } catch { /* private mode */ }
    paint();
  });
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(menu.classList.contains("open")));
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target as Node)) menu.classList.remove("open");
  });
}

const textEl = document.getElementById("demo-text") as HTMLTextAreaElement;
const dialectEl = document.getElementById("dialect") as HTMLSelectElement;
const checkBtn = document.getElementById("check-btn") as HTMLButtonElement;
const issuesEl = document.getElementById("issues") as HTMLElement;
const statsEl = document.getElementById("stats") as HTMLElement;
const engineEl = document.getElementById("engine-pill") as HTMLElement;

let checking = false;
let dirty = true;
let debounceTimer = 0;

function renderStats() {
  const s = readability(textEl.value);
  const mins = Math.floor(s.readingTimeSeconds / 60);
  const secs = Math.round(s.readingTimeSeconds % 60);
  const time = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  statsEl.innerHTML =
    `<span><b>${s.words}</b> words</span>` +
    `<span><b>${s.sentences}</b> sentences</span>` +
    `<span><b>${s.avgWordsPerSentence}</b> words/sentence</span>` +
    `<span><b>${time}</b> read</span>` +
    `<span>Flesch <b>${Math.round(s.fleschEase)}</b></span>` +
    `<span><b>${s.clarityLabel}</b></span>`;
}

function kindClass(kind: string): string {
  const k = kind.replace(/[^A-Za-z]/g, "");
  return `k-${k}`;
}

function renderIssues(issues: Issue[]) {
  if (!issues.length) {
    issuesEl.innerHTML = '<div class="no-issues">✓ no issues found</div>';
    return;
  }
  issuesEl.innerHTML = "";
  for (const issue of issues) {
    const div = document.createElement("div");
    div.className = `issue ${kindClass(issue.kind)}`;

    const head = document.createElement("div");
    head.className = "issue-head";
    const excerpt = document.createElement("span");
    excerpt.className = "excerpt";
    excerpt.textContent = `"${issue.excerpt}"`;
    const kind = document.createElement("span");
    kind.className = "kind";
    kind.textContent = issue.kind;
    head.append(excerpt, kind);

    const msg = document.createElement("div");
    msg.className = "issue-msg";
    msg.textContent = issue.message;

    div.append(head, msg);

    for (const sug of issue.suggestions.slice(0, 5)) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.textContent = `Fix → ${sug}`;
      chip.addEventListener("click", () => {
        applyEdit(textEl, issue.offset, issue.length, sug);
        dirty = true;
        void runCheck();
      });
      div.appendChild(chip);
    }
    issuesEl.appendChild(div);
  }
}

async function runCheck() {
  if (checking) {
    dirty = true;
    return;
  }
  checking = true;
  dirty = false;
  renderStats();
  const result = await checkTextDetailed(textEl.value, {
    dialect: dialectEl.value as DialectName,
  });
  engineEl.textContent =
    result.engine === "harper"
      ? "engine: Harper WASM"
      : result.engine === "fallback"
        ? "engine: fallback"
        : "engine: idle";
  engineEl.className = `engine-pill ${result.engine}`;
  renderIssues(result.issues);
  checking = false;
  if (dirty) void runCheck();
}

textEl.addEventListener("input", () => {
  dirty = true;
  renderStats();
  clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => void runCheck(), 500);
});
dialectEl.addEventListener("change", () => {
  dirty = true;
  void runCheck();
});
checkBtn.addEventListener("click", () => void runCheck());

wireChrome();
renderStats();
void runCheck();
