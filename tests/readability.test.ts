import { describe, it, expect } from "vitest";
import { readability } from "../src/lib/readability";

describe("readability", () => {
  it("counts words, sentences, characters", () => {
    const s = readability("The quick brown fox jumps over the lazy dog.");
    expect(s.words).toBe(9);
    expect(s.sentences).toBe(1);
    expect(s.characters).toBe(44);
  });

  it("computes reading time from word count", () => {
    const s = readability(new Array(450).fill("word").join(" ") + ".");
    expect(s.words).toBe(450);
    expect(s.readingTimeSeconds).toBeGreaterThanOrEqual(100);
  });

  it("keeps flesch ease within 0-100 and gives a label", () => {
    const easy = readability("See the cat run. The cat is fast. Run cat run.");
    expect(easy.fleschEase).toBeGreaterThanOrEqual(0);
    expect(easy.fleschEase).toBeLessThanOrEqual(100);
    expect(easy.clarityLabel).toBe("Clear");

    const dense = readability(
      "Notwithstanding the aforementioned jurisprudential considerations, " +
        "the phenomenological conceptualization of intersubjective " +
        "epistemological frameworks necessitates reconceptualization."
    );
    expect(dense.clarityLabel).toBe("Dense");
  });

  it("handles empty text", () => {
    const s = readability("");
    expect(s.words).toBe(0);
    expect(s.sentences).toBe(1);
    expect(s.fleschEase).toBe(0);
  });
});
