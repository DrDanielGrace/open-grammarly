/** 100% local readability metrics — no network, no dependencies. */

export interface ReadabilityStats {
  words: number;
  characters: number;
  sentences: number;
  readingTimeSeconds: number;
  avgWordsPerSentence: number;
  fleschEase: number;
  clarityLabel: "Clear" | "Standard" | "Dense";
}

const WORD_RE = /[\p{L}\p{N}'’-]+/gu;
const SENTENCE_RE = /[^.!?…]+[.!?…]+(?=\s|$)|[^.!?…]+$/g;

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  // Strip silent trailing e/es/ed
  const core = w.replace(/(?:es|ed|e)$/, "");
  const groups = core.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function readability(text: string): ReadabilityStats {
  const words = text.match(WORD_RE) ?? [];
  const wordCount = words.length;
  const sentences = (text.match(SENTENCE_RE) ?? [])
    .map((s) => s.trim())
    .filter((s) => s.length > 0).length;
  const sentenceCount = Math.max(1, sentences);
  const characters = text.length;

  let syllables = 0;
  for (const w of words) syllables += countSyllables(w);

  const avgWordsPerSentence = wordCount / sentenceCount;
  const avgSyllablesPerWord = wordCount ? syllables / wordCount : 0;

  // Flesch Reading Ease
  const flesch = wordCount
    ? 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord
    : 0;
  const fleschEase = Math.min(100, Math.max(0, Math.round(flesch * 10) / 10));

  const clarityLabel: ReadabilityStats["clarityLabel"] =
    fleschEase >= 70 ? "Clear" : fleschEase >= 50 ? "Standard" : "Dense";

  return {
    words: wordCount,
    characters,
    sentences: sentenceCount,
    readingTimeSeconds: Math.max(1, Math.round((wordCount / 225) * 60)),
    avgWordsPerSentence: Math.round(avgWordsPerSentence * 10) / 10,
    fleschEase,
    clarityLabel,
  };
}
