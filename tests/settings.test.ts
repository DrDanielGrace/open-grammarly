import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  addDictionaryWord,
  DEFAULT_SETTINGS,
  isHostPaused,
  loadSettings,
  normalizeDialect,
  normalizeDictionary,
  removeDictionaryWord,
  saveSettings,
  setStorageAdapter,
  togglePausedHost,
  type StorageAdapter,
} from "../src/lib/settings";

describe("normalizeDialect", () => {
  it("accepts all supported dialects case-insensitively", () => {
    expect(normalizeDialect("american")).toBe("American");
    expect(normalizeDialect("BRITISH")).toBe("British");
    expect(normalizeDialect("Nigerian")).toBe("Nigerian");
    expect(normalizeDialect("canadian")).toBe("Canadian");
    expect(normalizeDialect("australian")).toBe("Australian");
    expect(normalizeDialect("Indian")).toBe("Indian");
  });

  it("falls back to the default for junk input", () => {
    expect(normalizeDialect("klingon")).toBe(DEFAULT_SETTINGS.dialect);
    expect(normalizeDialect(null)).toBe(DEFAULT_SETTINGS.dialect);
    expect(normalizeDialect(42)).toBe(DEFAULT_SETTINGS.dialect);
  });
});

describe("dictionary helpers", () => {
  it("dedupes case-insensitively and trims", () => {
    expect(
      normalizeDictionary([" Lagos ", "lagos", "Naira", "", "  "])
    ).toEqual(["Lagos", "Naira"]);
  });

  it("add and remove round-trip", () => {
    let dict = addDictionaryWord([], "Jollof");
    dict = addDictionaryWord(dict, "jollof"); // dup — stays single
    dict = addDictionaryWord(dict, "Danfo");
    expect(dict).toEqual(["Jollof", "Danfo"]);
    expect(removeDictionaryWord(dict, " JOLLOF ")).toEqual(["Danfo"]);
  });
});

describe("paused hosts", () => {
  it("toggles and normalizes hostnames", () => {
    let hosts = togglePausedHost([], "WWW.Example.COM");
    expect(isHostPaused(hosts, "example.com")).toBe(true);
    expect(isHostPaused(hosts, "www.example.com")).toBe(true);
    hosts = togglePausedHost(hosts, "example.com");
    expect(isHostPaused(hosts, "example.com")).toBe(false);
  });
});

describe("chrome.storage-backed load/save", () => {
  let store: Map<string, unknown>;
  const fake: StorageAdapter = {
    get: async (keys) => {
      const out: Record<string, unknown> = {};
      for (const k of keys) if (store.has(k)) out[k] = store.get(k);
      return out;
    },
    set: async (v) => {
      for (const [k, val] of Object.entries(v)) store.set(k, val);
    },
  };

  beforeEach(() => {
    store = new Map();
    setStorageAdapter(fake);
  });
  afterEach(() => setStorageAdapter(null));

  it("returns defaults for a fresh store", async () => {
    const s = await loadSettings();
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it("persists a patched dictionary and dialect", async () => {
    await saveSettings({ dialect: "British", dictionary: ["Lagos", "lagos"] });
    const s = await loadSettings();
    expect(s.dialect).toBe("British");
    expect(s.dictionary).toEqual(["Lagos"]);
  });

  it("merges partial patches", async () => {
    await saveSettings({ pausedHosts: ["example.com"] });
    await saveSettings({ dictionary: ["Naira"] });
    const s = await loadSettings();
    expect(s.pausedHosts).toEqual(["example.com"]);
    expect(s.dictionary).toEqual(["Naira"]);
    expect(s.dialect).toBe(DEFAULT_SETTINGS.dialect);
  });
});
