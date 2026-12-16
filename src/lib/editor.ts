/**
 * Non-destructive editing engine for <textarea>, <input>, and
 * contenteditable rich text. Offsets are plain-text offsets — the same
 * offsets Harper produces — and mapOffsetToDomRange keeps them perfectly
 * aligned with the DOM TreeWalker.
 */

export type EditableElement =
  | HTMLTextAreaElement
  | HTMLInputElement
  | (HTMLElement & { isContentEditable?: boolean });

export interface TextEdit {
  offset: number;
  length: number;
  replacement: string;
}

export interface DomRangeEndpoints {
  startNode: Text;
  startOffset: number;
  endNode: Text;
  endOffset: number;
}

export function isTextField(el: Element): el is HTMLTextAreaElement | HTMLInputElement {
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
}

export function isEditable(el: Element): boolean {
  if (isTextField(el)) return true;
  if (!(el instanceof HTMLElement)) return false;
  // isContentEditable isn't implemented everywhere (e.g. JSDOM) — also
  // honor an explicit contenteditable attribute that isn't "false".
  if (el.isContentEditable) return true;
  const attr = el.getAttribute("contenteditable");
  return attr !== null && attr.toLowerCase() !== "false";
}

/**
 * Read plain text exactly as the offset mapper walks it: `value` for
 * textarea/input, concatenated text-node contents for contenteditable.
 */
export function getEditableText(el: Element): string {
  if (isTextField(el)) return el.value;
  if (el instanceof HTMLElement) {
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let out = "";
    let node = walker.nextNode();
    while (node) {
      out += node.nodeValue ?? "";
      node = walker.nextNode();
    }
    return out;
  }
  return "";
}

/**
 * Map a plain-text [offset, offset+length) span to a DOM Range across
 * arbitrary inline markup (<b>, <i>, <a>, <span>, <p> boundaries).
 */
export function mapOffsetToDomRange(
  root: Element,
  offset: number,
  length: number
): { range: Range; endpoints: DomRangeEndpoints } | null {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cursor = 0;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    const nodeStart = cursor;
    const nodeEnd = cursor + len;
    if (!startNode && offset >= nodeStart && offset <= nodeEnd) {
      startNode = node;
      startOffset = offset - nodeStart;
    }
    if (startNode && offset + length <= nodeEnd) {
      endNode = node;
      endOffset = offset + length - nodeStart;
      break;
    }
    cursor = nodeEnd;
    node = walker.nextNode() as Text | null;
  }

  if (!startNode || !endNode) return null;
  const range = doc.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return {
    range,
    endpoints: { startNode, startOffset, endNode, endOffset },
  };
}

function dispatchInput(el: Element): void {
  el.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText" })
  );
}

/**
 * Apply a single replacement at [offset, offset+length).
 *
 * - textarea/input: setRangeText + input event (native setter fallback).
 * - contenteditable: exact Range select -> execCommand("insertText") to
 *   preserve formatting and the undo stack; falls back to
 *   deleteContents + insertNode. NEVER assigns innerText.
 */
export function applyEdit(
  el: Element,
  offset: number,
  length: number,
  replacement: string
): boolean {
  if (!isEditable(el)) return false;

  if (isTextField(el)) {
    try {
      el.setRangeText(replacement, offset, offset + length, "end");
    } catch {
      const proto = Object.getPrototypeOf(el) as
        | HTMLTextAreaElement
        | HTMLInputElement;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      const current = el.value;
      const next =
        current.slice(0, offset) + replacement + current.slice(offset + length);
      if (desc?.set) desc.set.call(el, next);
      else (el as HTMLInputElement).value = next;
      const caret = offset + replacement.length;
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        /* not all input types support selection */
      }
    }
    dispatchInput(el);
    return true;
  }

  const mapped = mapOffsetToDomRange(el, offset, length);
  if (!mapped) return false;
  const { range } = mapped;
  const sel = el.ownerDocument.getSelection();
  try {
    sel?.removeAllRanges();
    sel?.addRange(range);
    const ok = el.ownerDocument.execCommand(
      "insertText",
      false,
      replacement
    );
    if (ok) {
      dispatchInput(el);
      return true;
    }
  } catch {
    /* fall through to manual replacement */
  }

  // Fallback: manual range surgery (keeps surrounding formatting intact)
  try {
    range.deleteContents();
    range.insertNode(el.ownerDocument.createTextNode(replacement));
    range.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(range);
    dispatchInput(el);
    return true;
  } catch {
    return false;
  }
}

/**
 * Apply multiple non-overlapping edits back-to-front so earlier offsets
 * remain valid while later text mutates.
 */
export function applyAllEdits(el: Element, edits: TextEdit[]): number {
  const sorted = [...edits]
    .filter((e) => e.length >= 0)
    .sort((a, b) => b.offset - a.offset);
  let applied = 0;
  for (const e of sorted) {
    if (applyEdit(el, e.offset, e.length, e.replacement)) applied++;
  }
  return applied;
}
