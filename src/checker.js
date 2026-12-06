// Harper-backed checker with built-in fallback.
// Same contract: checkText(text) -> Promise<[{offset, length, message, suggestions[]}]>
import { LocalLinter, Dialect } from "./vendor/harper/harper-index.js";
import { binaryInlined } from "./vendor/harper/harper-binaryInlined.js";

let linterPromise = null;

function getLinter() {
  if (!linterPromise) {
    linterPromise = (async () => {
      const linter = new LocalLinter({ binary: binaryInlined, dialect: Dialect.American });
      await linter.setup();
      return linter;
    })().catch((e) => {
      linterPromise = null;
      throw e;
    });
  }
  return linterPromise;
}

// Built-in fallback: same rules as v0.1.0. Used if WASM fails.
export function checkTextFallback(text) {
  const issues = [];
  if (!text || typeof text !== "string") return issues;
  const push = (offset, length, message, suggestions) => {
    issues.push({ offset, length, message, suggestions: suggestions || [] });
  };
  let m;
  const doubleSpace = /  +/g;
  while ((m = doubleSpace.exec(text)) !== null) push(m.index, m[0].length, "Multiple spaces", [" "]);
  const repeated = /\b(\w+)\s+\1\b/gi;
  while ((m = repeated.exec(text)) !== null) push(m.index, m[0].length, `Repeated word "${m[1]}"`, [m[1]]);
  const typos = {
    teh: "the", recieve: "receive", adress: "address", occured: "occurred",
    seperate: "separate", definately: "definitely", dont: "don't", cant: "can't", wont: "won't",
  };
  const word = /\b[a-zA-Z']+\b/g;
  while ((m = word.exec(text)) !== null) {
    const w = m[0];
    const lower = w.toLowerCase();
    if (typos[lower]) {
      let fix = typos[lower];
      if (w[0] === w[0].toUpperCase()) fix = fix[0].toUpperCase() + fix.slice(1);
      push(m.index, w.length, `Possible typo: "${w}"`, [fix]);
    }
  }
  const noSpace = /([.!?])([A-Z])/g;
  while ((m = noSpace.exec(text)) !== null) push(m.index, 2, "Missing space after punctuation", [`${m[1]} ${m[2]}`]);
  issues.sort((a, b) => a.offset - b.offset);
  return issues;
}

export async function checkText(text) {
  return (await checkTextDetailed(text)).issues;
}

export async function checkTextDetailed(text) {
  if (!text || typeof text !== "string") return { issues: [], engine: "none", error: null };
  const slice = text.slice(0, 20000);
  try {
    const linter = await getLinter();
    const lints = await linter.lint(slice);
    const issues = lints.map((lint) => {
      const span = lint.span();
      const suggestions = lint.suggestions().map((s) => s.get_replacement_text());
      return { offset: span.start, length: span.end - span.start, message: lint.message(), suggestions };
    });
    return { issues, engine: "harper", error: null };
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error("[open-grammarly] Harper failed, using fallback:", msg);
    return { issues: checkTextFallback(slice), engine: "fallback", error: msg };
  }
}
