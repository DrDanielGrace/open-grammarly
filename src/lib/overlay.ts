/**
 * Shadow-DOM overlay: inline underline bars, compact status pill, and the
 * issue popover. All UI lives in one shadow root so page CSS can never
 * break extension styles and vice-versa.
 */

import type { Issue } from "./checker";
import type { ReadabilityStats } from "./readability";

export interface UnderlineBar {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: string;
  issueIndex: number;
}

const HOST_ID = "__og_shadow_host";

const CSS = `
:host { all: initial; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.bar {
  position: absolute; height: 2.5px; border-radius: 2px; pointer-events: auto;
  cursor: pointer; opacity: 0.85;
}
.bar:hover { opacity: 1; height: 3px; }
.bar.spelling, .bar.typo { background: #e5484d; }
.bar.grammar, .bar.punctuation, .bar.agreement, .bar.boundaryerror,
.bar.capitalization, .bar.wordorder, .bar.usage { background: #3e63dd; }
.bar.style, .bar.readability, .bar.enhancement, .bar.redundancy,
.bar.repetition, .bar.miscellaneous, .bar.nonstandard, .bar.regionalism,
.bar.formatting, .bar.wordchoice, .bar.malapropism, .bar.eggcorn {
  background: #f5a623;
}
.pill {
  position: fixed; z-index: 2147483647; pointer-events: auto;
  font: 600 11px/1 ui-monospace, Menlo, monospace;
  padding: 4px 9px; border-radius: 999px; cursor: pointer;
  background: #0c1322; color: #e6edf7;
  border: 1px solid #2a3652; box-shadow: 0 4px 16px rgba(0,0,0,.35);
  transition: transform .12s ease;
}
.pill:hover { transform: scale(1.06); }
.pill.ok { color: #30d97c; border-color: rgba(48,217,124,.45); }
.pill.issues { color: #ffb224; border-color: rgba(255,178,36,.4); }
.popover {
  position: fixed; z-index: 2147483647; width: 300px; max-height: 60vh;
  overflow-y: auto; pointer-events: auto;
  background: #0c1322; color: #e6edf7; border: 1px solid #2a3652;
  border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,.5);
  font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.pop-head { display: flex; align-items: center; gap: 6px; padding: 9px 10px;
  border-bottom: 1px solid #1c2740; font-weight: 650; }
.pop-head .kind { font: 600 10px/1 ui-monospace, monospace; text-transform: uppercase;
  letter-spacing: .08em; color: #7c8aa5; }
.pop-head .x { margin-left: auto; background: none; border: 0; color: #7c8aa5;
  font-size: 15px; cursor: pointer; padding: 0 2px; }
.pop-head .x:hover { color: #e6edf7; }
.pop-body { padding: 9px 10px; }
.msg { font-size: 12.5px; margin-bottom: 6px; }
.excerpt { font-family: ui-monospace, monospace; font-size: 11.5px; color: #7c8aa5;
  background: #0a0f1c; border: 1px solid #1c2740; border-radius: 5px;
  padding: 4px 6px; margin-bottom: 8px; word-break: break-word; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
.chip {
  font-size: 12px; padding: 4px 9px; border-radius: 6px; cursor: pointer;
  background: #16203a; color: #7ee2b0; border: 1px solid #23513a;
}
.chip:hover { background: #1d2b4d; border-color: #30d97c; }
.actions { display: flex; flex-wrap: wrap; gap: 5px; }
.btn {
  font: 600 11px/1 -apple-system, sans-serif; padding: 6px 10px;
  border-radius: 6px; cursor: pointer; border: 1px solid #2a3652;
  background: #111a2e; color: #e6edf7;
}
.btn:hover { border-color: #30d97c; color: #30d97c; }
.btn.primary { background: #12351f; border-color: #23513a; color: #7ee2b0; }
.stats {
  display: flex; gap: 10px; padding: 7px 10px; border-top: 1px solid #1c2740;
  font: 600 10.5px/1 ui-monospace, monospace; color: #7c8aa5;
  text-transform: uppercase; letter-spacing: .06em;
}
.stats .clarity { color: #30d97c; }
`;

export interface PopoverModel {
  issue: Issue;
  stats: ReadabilityStats;
  onFix: (issue: Issue, replacement: string) => void;
  onFixAll: () => void;
  onAddToDictionary: (word: string) => void;
  onIgnore: (issue: Issue) => void;
  onPauseSite: () => void;
}

export class Overlay {
  readonly host: HTMLElement;
  private root: ShadowRoot;
  private layer: HTMLElement;
  private pill: HTMLElement | null = null;
  private popover: HTMLElement | null = null;

  constructor(doc: Document) {
    this.host = doc.createElement("div");
    this.host.id = HOST_ID;
    this.root = this.host.attachShadow({ mode: "open" });
    const style = doc.createElement("style");
    style.textContent = CSS;
    this.layer = doc.createElement("div");
    this.layer.className = "layer";
    this.root.append(style, this.layer);
    doc.documentElement.appendChild(this.host);
  }

  destroy(): void {
    this.host.remove();
  }

  // ---- underlines ----

  renderUnderlines(bars: UnderlineBar[], onClick: (issueIndex: number) => void): void {
    this.clearUnderlines();
    const doc = this.layer.ownerDocument;
    for (const bar of bars) {
      const el = doc.createElement("div");
      el.className = `bar ${bar.kind.toLowerCase()}`;
      el.style.left = `${bar.x}px`;
      el.style.top = `${bar.y}px`;
      el.style.width = `${bar.w}px`;
      el.style.height = `${bar.h}px`;
      el.dataset.issueIndex = String(bar.issueIndex);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick(bar.issueIndex);
      });
      this.layer.appendChild(el);
    }
  }

  clearUnderlines(): void {
    for (const el of Array.from(this.layer.querySelectorAll(".bar"))) el.remove();
  }

  // ---- status pill ----

  showPill(anchor: DOMRect, count: number, onClick: () => void): void {
    this.hidePill();
    const doc = this.layer.ownerDocument;
    const pill = doc.createElement("button");
    pill.className = `pill ${count === 0 ? "ok" : "issues"}`;
    pill.type = "button";
    pill.textContent = count === 0 ? "OK" : String(count);
    pill.style.left = `${Math.max(8, anchor.right - 44)}px`;
    pill.style.top = `${anchor.bottom + 6}px`;
    pill.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    this.root.appendChild(pill);
    this.pill = pill;
  }

  hidePill(): void {
    this.pill?.remove();
    this.pill = null;
  }

  // ---- popover ----

  showPopover(anchor: DOMRect, model: PopoverModel): void {
    this.hidePopover();
    const doc = this.layer.ownerDocument;
    const { issue, stats } = model;

    const pop = doc.createElement("div");
    pop.className = "popover";

    const head = doc.createElement("div");
    head.className = "pop-head";
    const kind = doc.createElement("span");
    kind.className = "kind";
    kind.textContent = issue.kind;
    const x = doc.createElement("button");
    x.className = "x";
    x.type = "button";
    x.textContent = "x";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", () => this.hidePopover());
    head.append(kind, x);

    const body = doc.createElement("div");
    body.className = "pop-body";
    const msg = doc.createElement("div");
    msg.className = "msg";
    msg.textContent = issue.message;
    const excerpt = doc.createElement("div");
    excerpt.className = "excerpt";
    excerpt.textContent = issue.excerpt;
    body.append(msg, excerpt);

    if (issue.suggestions.length) {
      const chips = doc.createElement("div");
      chips.className = "chips";
      for (const s of issue.suggestions.slice(0, 6)) {
        const chip = doc.createElement("button");
        chip.className = "chip";
        chip.type = "button";
        chip.textContent = s;
        chip.addEventListener("click", () => model.onFix(issue, s));
        chips.appendChild(chip);
      }
      body.appendChild(chips);
    }

    const actions = doc.createElement("div");
    actions.className = "actions";
    const mkBtn = (label: string, cls: string, fn: () => void) => {
      const b = doc.createElement("button");
      b.className = `btn ${cls}`;
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", fn);
      actions.appendChild(b);
    };
    if (issue.suggestions.length) mkBtn("Fix all", "primary", model.onFixAll);
    mkBtn("Add to dictionary", "", () => model.onAddToDictionary(issue.excerpt.trim()));
    mkBtn("Ignore", "", () => model.onIgnore(issue));
    mkBtn("Pause on this site", "", model.onPauseSite);
    body.appendChild(actions);

    const statsEl = doc.createElement("div");
    statsEl.className = "stats";
    statsEl.innerHTML = "";
    const w = doc.createElement("span");
    w.textContent = `${stats.words} words`;
    const rt = doc.createElement("span");
    rt.textContent = `${Math.max(1, Math.round(stats.readingTimeSeconds / 60))} min read`;
    const cl = doc.createElement("span");
    cl.className = "clarity";
    cl.textContent = stats.clarityLabel;
    statsEl.append(w, rt, cl);

    pop.append(head, body, statsEl);

    // Position: prefer below-right of anchor, clamp into viewport
    const vw = doc.defaultView?.innerWidth ?? 360;
    const vh = doc.defaultView?.innerHeight ?? 640;
    let left = Math.min(anchor.left, vw - 312);
    let top = anchor.bottom + 8;
    if (top + 220 > vh) top = Math.max(8, anchor.top - 230);
    pop.style.left = `${Math.max(8, left)}px`;
    pop.style.top = `${top}px`;

    this.root.appendChild(pop);
    this.popover = pop;
  }

  hidePopover(): void {
    this.popover?.remove();
    this.popover = null;
  }

  get popoverOpen(): boolean {
    return this.popover !== null;
  }
}

export function mountOverlay(doc: Document): Overlay {
  const existing = doc.getElementById(HOST_ID);
  if (existing) existing.remove();
  return new Overlay(doc);
}

// ---------- textarea measurement mirror ----------

const MIRROR_PROPS = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing",
  "lineHeight", "textTransform", "textIndent", "paddingTop", "paddingRight",
  "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth",
  "borderBottomWidth", "borderLeftWidth", "boxSizing", "tabSize",
] as const;

/**
 * Measure viewport rects for a text span inside a textarea/input using a
 * hidden mirror element — the standard technique for textarea overlays.
 */
export function measureTextareaRects(
  el: HTMLTextAreaElement | HTMLInputElement,
  offset: number,
  length: number
): DOMRect[] {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  if (!view) return [];

  const mirror = doc.createElement("div");
  const cs = view.getComputedStyle(el);
  const mirrorStyle = mirror.style;
  mirrorStyle.position = "absolute";
  mirrorStyle.visibility = "hidden";
  mirrorStyle.whiteSpace = "pre-wrap";
  mirrorStyle.overflowWrap = "break-word";
  mirrorStyle.top = "-9999px";
  mirrorStyle.left = "0";
  for (const prop of MIRROR_PROPS) {
    (mirrorStyle as unknown as Record<string, string>)[prop] =
      cs[prop as keyof CSSStyleDeclaration] as string;
  }
  mirrorStyle.width = `${el.clientWidth}px`;

  const text = el.value;
  const before = text.slice(0, offset);
  const target = text.slice(offset, offset + length);
  mirror.textContent = before;
  const marker = doc.createElement("span");
  marker.textContent = target || " ";
  mirror.appendChild(marker);
  const after = doc.createElement("span");
  after.textContent = text.slice(offset + length);
  mirror.appendChild(after);

  doc.body.appendChild(mirror);
  const mirrorRect = mirror.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const rects = Array.from(marker.getClientRects()).map(
    (r) =>
      new DOMRect(
        r.x - mirrorRect.x + elRect.x - el.scrollLeft,
        r.y - mirrorRect.y + elRect.y - el.scrollTop,
        r.width,
        r.height
      )
  );
  mirror.remove();
  return rects;
}
