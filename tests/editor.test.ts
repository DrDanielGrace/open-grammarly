// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import {
  applyAllEdits,
  applyEdit,
  getEditableText,
  isEditable,
  isTextField,
  mapOffsetToDomRange,
} from "../src/lib/editor";

describe("isEditable / isTextField", () => {
  it("classifies fields and contenteditable elements", () => {
    const ta = document.createElement("textarea");
    const input = document.createElement("input");
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    const plain = document.createElement("div");

    expect(isTextField(ta)).toBe(true);
    expect(isTextField(input)).toBe(true);
    expect(isEditable(div)).toBe(true);
    expect(isEditable(plain)).toBe(false);
  });
});

describe("getEditableText", () => {
  it("reads textarea value", () => {
    const ta = document.createElement("textarea");
    ta.value = "hello world";
    expect(getEditableText(ta)).toBe("hello world");
  });

  it("concatenates contenteditable text nodes in DOM order", () => {
    const div = document.createElement("div");
    div.innerHTML = "<b>bold</b> plain <i>it</i>";
    div.setAttribute("contenteditable", "true");
    expect(getEditableText(div)).toBe("bold plain it");
  });
});

describe("mapOffsetToDomRange", () => {
  it("maps a span inside a single text node", () => {
    const div = document.createElement("div");
    div.textContent = "hello world";
    const mapped = mapOffsetToDomRange(div, 6, 5);
    expect(mapped).not.toBeNull();
    expect(mapped!.endpoints.startNode.nodeValue).toBe("hello world");
    expect(mapped!.endpoints.startOffset).toBe(6);
    expect(mapped!.endpoints.endOffset).toBe(11);
  });

  it("maps a span crossing element boundaries", () => {
    const div = document.createElement("div");
    div.innerHTML = "<b>bold</b> and <i>ital</i>";
    // "bold and ital" — grab "ld and it" crossing <b>, text, <i>
    const mapped = mapOffsetToDomRange(div, 2, 9);
    expect(mapped).not.toBeNull();
    expect(mapped!.range.toString()).toBe("ld and it");
    expect(mapped!.endpoints.startNode.nodeValue).toBe("bold");
    expect(mapped!.endpoints.startOffset).toBe(2);
    expect(mapped!.endpoints.endNode.nodeValue).toBe("ital");
    expect(mapped!.endpoints.endOffset).toBe(2);
  });

  it("returns null for out-of-range offsets", () => {
    const div = document.createElement("div");
    div.textContent = "short";
    expect(mapOffsetToDomRange(div, 0, 100)).toBeNull();
  });
});

describe("applyEdit — textarea", () => {
  it("replaces a span preserving surrounding text and cursor", () => {
    const ta = document.createElement("textarea");
    document.body.appendChild(ta);
    ta.value = "the quick brwn fox jumps";
    const offset = ta.value.indexOf("brwn");
    let sawInput = false;
    ta.addEventListener("input", () => (sawInput = true));

    expect(applyEdit(ta, offset, 4, "brown")).toBe(true);
    expect(ta.value).toBe("the quick brown fox jumps");
    expect(sawInput).toBe(true);
    expect(ta.selectionStart).toBe(offset + "brown".length);
    ta.remove();
  });
});

describe("applyEdit — contenteditable", () => {
  it("replaces only the target span without destroying <b>/<i> markup", () => {
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    div.innerHTML = "<b>bold</b> plaiin <i>it</i>";
    document.body.appendChild(div);

    const offset = getEditableText(div).indexOf("plaiin");
    expect(applyEdit(div, offset, 6, "plain")).toBe(true);

    // Formatting markup survives; only the word changed
    expect(div.querySelector("b")!.textContent).toBe("bold");
    expect(div.querySelector("i")!.textContent).toBe("it");
    expect(getEditableText(div)).toBe("bold plain it");
    div.remove();
  });

  it("replaces a span that crosses element boundaries", () => {
    const div = document.createElement("div");
    div.setAttribute("contenteditable", "true");
    div.innerHTML = "<b>abc</b><i>def</i>";
    document.body.appendChild(div);
    // text = "abcdef" — replace "cd" (crossing b/i boundary) with "X"
    expect(applyEdit(div, 2, 2, "X")).toBe(true);
    expect(getEditableText(div)).toBe("abXef");
    div.remove();
  });
});

describe("applyAllEdits", () => {
  it("applies multiple edits without offset drift", () => {
    const ta = document.createElement("textarea");
    document.body.appendChild(ta);
    ta.value = "teh cat sat on teh mat";
    const first = ta.value.indexOf("teh");
    const second = ta.value.indexOf("teh", first + 1);
    const applied = applyAllEdits(ta, [
      { offset: first, length: 3, replacement: "the" },
      { offset: second, length: 3, replacement: "the" },
    ]);
    expect(applied).toBe(2);
    expect(ta.value).toBe("the cat sat on the mat");
    ta.remove();
  });

  it("handles edits that change length", () => {
    const ta = document.createElement("textarea");
    document.body.appendChild(ta);
    ta.value = "a bb ccc dddd";
    const applied = applyAllEdits(ta, [
      { offset: 2, length: 2, replacement: "BB-longer" },
      { offset: 9, length: 4, replacement: "DD" },
    ]);
    expect(applied).toBe(2);
    expect(ta.value).toBe("a BB-longer ccc DD");
    ta.remove();
  });
});
