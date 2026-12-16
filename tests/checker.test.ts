import { describe, it, expect } from "vitest";
import { copyFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBinaryModuleFromUrl } from "harper.js";
import { checkTextDetailed, checkTextFallback } from "../src/lib/checker";
import { NIGERIAN_ENGLISH_WORDS } from "../src/lib/settings";

// harper.js's Node file:// loader uses `new URL(url).pathname` without
// decoding, which breaks on paths containing spaces — copy the slim wasm
// to a clean /tmp path and build a BinaryModule pointing at it.
const wasmSrc = fileURLToPath(
  new URL(
    "../node_modules/harper.js/dist/harper_wasm_slim_bg.wasm",
    import.meta.url
  )
);
const wasmTmp = join(tmpdir(), "open-grammarly-test-harper_slim.wasm");
copyFileSync(wasmSrc, wasmTmp);
const binary = createBinaryModuleFromUrl(
  pathToFileURL(wasmTmp).href,
  "slim"
);

const NIGERIAN_SET = new Set(NIGERIAN_ENGLISH_WORDS.map((w) => w.toLowerCase()));
const check = (text: string, options = {}) =>
  checkTextDetailed(text, { ...options, binary });

describe("checkTextDetailed — real Harper WASM", () => {
  it("initializes the real WASM engine", async () => {
    const res = await check("This sentence is perfectly fine.");
    expect(res.engine).toBe("harper");
    expect(res.error).toBeNull();
  });

  it("detects spelling errors with suggestions and spans", async () => {
    const res = await check("Teh flurpsnack jumped over the fence.");
    const excerpts = res.issues.map((i) => i.excerpt.toLowerCase());
    // Coined word is unknown to every dictionary — proves flagging works
    expect(excerpts).toContain("flurpsnack");
    for (const i of res.issues) {
      expect(i.offset).toBeGreaterThanOrEqual(0);
      expect(i.length).toBeGreaterThan(0);
      expect(i.message.length).toBeGreaterThan(0);
      expect(typeof i.kind).toBe("string");
      expect(Array.isArray(i.suggestions)).toBe(true);
    }
  });

  it("detects grammar/agreement problems", async () => {
    const res = await check(
      "She don't know nothing about the subject they is discussing."
    );
    expect(res.issues.length).toBeGreaterThan(0);
  });

  it("detects repeated words", async () => {
    const res = await check("The the cat sat on the mat.");
    const repeated = res.issues.filter((i) =>
      i.excerpt.toLowerCase().includes("the the")
    );
    expect(repeated.length).toBeGreaterThanOrEqual(1);
  });

  it("accepts Nigerian English terms under the Nigerian dialect", async () => {
    const res = await check(
      "Teh okada man rode through Ikeja despite the wahala in Lagos."
    );
    const flagged = new Set(
      res.issues.map((i) => i.excerpt.trim().toLowerCase())
    );
    // Real typo still caught
    expect(flagged.has("teh")).toBe(true);
    // Nigerian terms must not be flagged as spelling errors
    for (const w of ["okada", "ikeja", "wahala", "lagos"]) {
      expect(NIGERIAN_SET.has(w)).toBe(true);
      expect(flagged.has(w)).toBe(false);
    }
  });

  it("still flags the same Nigerian words under British dialect (or accepts them)", async () => {
    // This just documents behavior — Nigerian must be <= British in issue
    // count on Nigerian-heavy text since it only adds vocabulary.
    const text = "Okada riders gather near Lekki when suya sellers arrive.";
    const british = await check(text, { dialect: "British" });
    const nigerian = await check(text, { dialect: "Nigerian" });
    expect(nigerian.issues.length).toBeLessThanOrEqual(british.issues.length);
  });

  it("suppresses flagged words via the personal dictionary", async () => {
    const text = "The flurpsnack mechanism improved output.";
    const without = await check(text);
    expect(
      without.issues.some((i) => i.excerpt.toLowerCase() === "flurpsnack")
    ).toBe(true);

    const withDict = await check(text, {
      dictionary: ["flurpsnack"],
    });
    expect(
      withDict.issues.some((i) => i.excerpt.toLowerCase() === "flurpsnack")
    ).toBe(false);
  });

  it("respects ignoredWords without mutating the dictionary", async () => {
    const text = "Teh flurpsnack works.";
    const res = await check(text, {
      ignoredWords: ["flurpsnack"],
    });
    const excerpts = res.issues.map((i) => i.excerpt.toLowerCase());
    expect(excerpts).not.toContain("flurpsnack");
    expect(excerpts).toContain("teh");
  });

  it("returns engine 'none' for empty input", async () => {
    const res = await check("   ");
    expect(res.engine).toBe("none");
    expect(res.issues).toEqual([]);
  });
});

describe("checkTextFallback", () => {
  it("finds common typos", () => {
    const issues = checkTextFallback("teh cat and teh dog");
    expect(issues.filter((i) => i.excerpt === "teh")).toHaveLength(2);
    expect(issues[0].kind).toBe("Spelling");
  });

  it("finds repeated words and double spaces", () => {
    const issues = checkTextFallback("the the  cat");
    const kinds = issues.map((i) => i.kind);
    expect(kinds).toContain("Repetition");
    expect(kinds).toContain("Formatting");
  });

  it("finds missing space after punctuation", () => {
    const issues = checkTextFallback("Hello.World");
    expect(issues.some((i) => i.kind === "Punctuation")).toBe(true);
  });

  it("returns [] for empty input", () => {
    expect(checkTextFallback("")).toEqual([]);
  });
});
