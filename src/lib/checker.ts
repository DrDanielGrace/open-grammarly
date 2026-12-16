/**
 * Harper-backed checker with a deterministic offline fallback.
 * Runs entirely locally — zero bytes ever leave the machine.
 */

import { LocalLinter, Dialect } from "harper.js";
import type { BinaryModule } from "harper.js";
import { slimBinary } from "harper.js/slimBinary";
import {
  NIGERIAN_ENGLISH_WORDS,
  type DialectName,
} from "./settings";

export interface Issue {
  offset: number;
  length: number;
  message: string;
  kind: string;
  suggestions: string[];
  excerpt: string;
}

export interface CheckOptions {
  dialect?: DialectName;
  dictionary?: string[];
  ignoredWords?: string[];
  binary?: BinaryModule;
}

export interface CheckResult {
  issues: Issue[];
  engine: "harper" | "fallback" | "none";
  error: string | null;
}

const MAX_TEXT = 50_000;

const HARPER_DIALECT: Record<DialectName, Dialect> = {
  American: Dialect.American,
  British: Dialect.British,
  // Nigerian English sits on British spelling rules plus the curated
  // Nigerian vocabulary imported below.
  Nigerian: Dialect.British,
  Canadian: Dialect.Canadian,
  Australian: Dialect.Australian,
  Indian: Dialect.Indian,
};

const linterCache = new Map<string, Promise<LocalLinter>>();
const importedWords = new Map<string, Set<string>>();

function resolveBinary(explicit?: BinaryModule): BinaryModule {
  if (explicit) return explicit;
  return slimBinary as unknown as BinaryModule;
}

async function getLinter(
  dialect: DialectName,
  dictionary: string[],
  binary?: BinaryModule
): Promise<LocalLinter> {
  const key = binary ? `custom-${dialect}` : `slim-${dialect}`;
  if (!linterCache.has(key)) {
    linterCache.set(
      key,
      (async () => {
        const linter = new LocalLinter({
          binary: resolveBinary(binary),
          dialect: HARPER_DIALECT[dialect],
        });
        await linter.setup();
        importedWords.set(key, new Set());
        return linter;
      })().catch((e) => {
        linterCache.delete(key);
        throw e;
      })
    );
  }
  const linter = await linterCache.get(key)!;

  // Incrementally import words (Nigerian vocabulary + personal dictionary).
  // Harper's dictionary matching is case-sensitive, so dedupe on the exact
  // form — "Okada" does not clear lowercase "okada".
  const imported = importedWords.get(key)!;
  const toImport: string[] = [];
  for (const w of dialect === "Nigerian" ? NIGERIAN_ENGLISH_WORDS : []) {
    if (!imported.has(w)) {
      imported.add(w);
      toImport.push(w);
    }
  }
  for (const w of dictionary) {
    if (!imported.has(w)) {
      imported.add(w);
      toImport.push(w);
      // Also import the lowercase form so dictionary words match
      // mid-sentence occurrences too.
      const lower = w.toLowerCase();
      if (lower !== w && !imported.has(lower)) {
        imported.add(lower);
        toImport.push(lower);
      }
    }
  }
  if (toImport.length) await linter.importWords(toImport);
  return linter;
}

function isWordLike(issue: Issue): boolean {
  return /^[\p{L}'-]+$/u.test(issue.excerpt.trim());
}

function filterIssues(
  issues: Issue[],
  ignoredWords: string[],
  dictionary: string[]
): Issue[] {
  if (!ignoredWords.length && !dictionary.length) return issues;
  const ignored = new Set(ignoredWords.map((w) => w.toLowerCase()));
  const dict = new Set(dictionary.map((w) => w.toLowerCase()));
  return issues.filter((i) => {
    const word = i.excerpt.trim().toLowerCase();
    if (ignored.has(word)) return false;
    if (isWordLike(i) && dict.has(word)) return false;
    return true;
  });
}

/**
 * Lint text with Harper. Returns mapped issues; on WASM failure falls back
 * to the deterministic regex engine and reports `engine: "fallback"`.
 */
export async function checkTextDetailed(
  text: string,
  options: CheckOptions = {}
): Promise<CheckResult> {
  if (!text || typeof text !== "string" || !text.trim()) {
    return { issues: [], engine: "none", error: null };
  }
  const slice = text.slice(0, MAX_TEXT);
  const dialect = options.dialect ?? "Nigerian";
  const dictionary = options.dictionary ?? [];
  const ignoredWords = options.ignoredWords ?? [];

  try {
    const linter = await getLinter(dialect, dictionary, options.binary);
    const lints = await linter.lint(slice, { language: "plaintext" });
    const issues: Issue[] = lints.map((lint) => {
      const span = lint.span();
      const offset = span.start;
      const length = Math.max(0, span.end - span.start);
      return {
        offset,
        length,
        message: lint.message(),
        kind: lint.lint_kind_pretty() || lint.lint_kind(),
        suggestions: lint
          .suggestions()
          .map((s) => s.get_replacement_text())
          .filter((s) => s.length > 0),
        excerpt: slice.slice(offset, offset + length),
      };
    });
    issues.sort((a, b) => a.offset - b.offset);
    return {
      issues: filterIssues(issues, ignoredWords, dictionary),
      engine: "harper",
      error: null,
    };
  } catch (e) {
    const msg = String((e && (e as Error).message) || e);
    console.error("[open-grammarly] Harper failed, using fallback:", msg);
    return {
      issues: filterIssues(checkTextFallback(slice), ignoredWords, dictionary),
      engine: "fallback",
      error: msg,
    };
  }
}

/** Deterministic offline fallback used when WASM cannot initialize. */
export function checkTextFallback(text: string): Issue[] {
  const issues: Issue[] = [];
  if (!text || typeof text !== "string") return issues;
  const push = (
    offset: number,
    length: number,
    message: string,
    suggestions: string[],
    kind = "Style"
  ) => {
    issues.push({
      offset,
      length,
      message,
      kind,
      suggestions,
      excerpt: text.slice(offset, offset + length),
    });
  };

  let m: RegExpExecArray | null;

  const doubleSpace = /  +/g;
  while ((m = doubleSpace.exec(text)) !== null) {
    push(m.index, m[0].length, "Multiple spaces", [" "], "Formatting");
  }

  const repeated = /\b([A-Za-z']+)\s+\1\b/gi;
  while ((m = repeated.exec(text)) !== null) {
    push(
      m.index,
      m[0].length,
      `Repeated word "${m[1]}"`,
      [m[1]],
      "Repetition"
    );
  }

  const typos: Record<string, string> = {
    teh: "the",
    recieve: "receive",
    adress: "address",
    occured: "occurred",
    seperate: "separate",
    definately: "definitely",
    dont: "don't",
    cant: "can't",
    wont: "won't",
    thier: "their",
    hte: "the",
    alot: "a lot",
  };
  const word = /\b[a-zA-Z']+\b/g;
  while ((m = word.exec(text)) !== null) {
    const w = m[0];
    const fix = typos[w.toLowerCase()];
    if (fix) {
      const cased =
        w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
      push(m.index, w.length, `Possible typo: "${w}"`, [cased], "Spelling");
    }
  }

  const noSpace = /([.!?])([A-Z])/g;
  while ((m = noSpace.exec(text)) !== null) {
    push(m.index, 2, "Missing space after punctuation", [`${m[1]} ${m[2]}`], "Punctuation");
  }

  issues.sort((a, b) => a.offset - b.offset);
  return issues;
}

/** Back-compat convenience: issues only. */
export async function checkText(
  text: string,
  options: CheckOptions = {}
): Promise<Issue[]> {
  return (await checkTextDetailed(text, options)).issues;
}
