/** Settings, dialects, dictionary, and pause state for Open Grammarly. */

export const DIALECTS = [
  "American",
  "British",
  "Nigerian",
  "Canadian",
  "Australian",
  "Indian",
] as const;

export type DialectName = (typeof DIALECTS)[number];

export interface Settings {
  dialect: DialectName;
  dictionary: string[];
  pausedHosts: string[];
  enabled: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  dialect: "Nigerian",
  dictionary: [],
  pausedHosts: [],
  enabled: true,
};

/**
 * Curated Nigerian English vocabulary: cities, states, institutions,
 * currency, food, and everyday terms that are correct in Nigerian English
 * but flagged by US/UK dictionaries. Imported into Harper on top of the
 * British dialect when the "Nigerian" dialect is selected.
 */
export const NIGERIAN_ENGLISH_WORDS: string[] = [
  // Cities & states
  "Lagos", "Abuja", "Ibadan", "Kano", "Port Harcourt", "Enugu", "Kaduna",
  "Benin", "Calabar", "Jos", "Ilorin", "Abeokuta", "Owerri", "Uyo", "Asaba",
  "Lekki", "Ikeja", "Victoria Island", "Ikoyi", "Surulere", "Yaba", "Ajah",
  "Wuse", "Maitama", "Asokoro", "Garki", "Onitsha", "Warri", "Sokoto",
  "Maiduguri", "Zaria", "Akure", "Osogbo", "Ado-Ekiti", "Minna", "Gombe",
  "Bauchi", "Katsina", "Lafia", "Yenagoa", "Awka", "Abakaliki", "Dutse",
  "Jalingo", "Damaturu", "Gusau", "Birnin Kebbi", "Oyo", "Ekiti", "Osun",
  "Ondo", "Ogun", "Delta", "Edo", "Bayelsa", "Anambra", "Imo", "Abia",
  "Ebonyi", "Cross River", "Akwa Ibom", "Nasarawa", "Niger", "Kwara",
  "Kogi", "Plateau", "Benue", "Taraba", "Adamawa", "Yobe", "Borno",
  "Kebbi", "Zamfara", "Jigawa", "Garki",
  // Institutions, exams & civic terms
  "WAEC", "NECO", "JAMB", "NYSC", "NYSCer", "UniLag", "NIN", "BVN", "PVC",
  "INEC", "EFCC", "NDIC", "NNPC", "NNPCL", "PHCN", "NEPA", "FRSC", "VIO",
  "LASTMA", "LIRS", "FIRS", "NAFDAC", "SON", "NIMC", "JAMBite",
  // Currency & money
  "Naira", "Kobo", "naira", "kobo",
  // Food
  "Jollof", "jollof", "Suya", "suya", "Egusi", "egusi", "Efo", "Amala",
  "Eba", "Fufu", "Pounded Yam", "Akara", "Moin Moin", "Moi Moi", "Puff Puff",
  "Chin Chin", "Kilishi", "Ofada", "Banga", "Ogbono", "Okro", "Abacha",
  "Nkwobi", "Pepper Soup", "Agege",
  // Transport & everyday terms
  "Danfo", "danfo", "Okada", "okada", "Keke", "keke", "Molue", "Korope",
  "BRT", "Marwa", "Kabu Kabu",
  // Common Nigerian English & Pidgin terms
  "Wahala", "wahala", "Oga", "oga", "Abeg", "abeg", "Sabi", "sabi",
  "Naija", "naija", "Oyinbo", "oyinbo", "Nko", "Wetin", "Dey", "Sha",
  "Sef", "Abi", "Kilode", "Kini", "Omo", "Jare", "Oya", "Oyato", "Waka",
  "Garri", "Odogwu", "Odoyewu", "Asun", "Parol", "Shenking", "Amebo",
  "Kolo", "Maga", "Yahooze",
  // Religions/social
  "Owambe", "owambe", "Aso Ebi", "Asoebi", "Ankara", "Gele", "Agbada",
  "Buba", "Iro", "Dashiki", "Babalawo", "Alhaji", "Alhaja", "Iya",
  "Baba", "Mama", "Nnamdi", "Chukwuemeka", "Olusegun", "Adaeze", "Ngozi",
  "Obinna", "Chiamaka", "Tunde", "Femi", "Yemi", "Segun", "Kunle",
  "Damilola", "Temilade", "Ayobamidele", "Oluwaseun", "Chidinma",
];

/** Storage adapter — injectable for tests. */
export interface StorageAdapter {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
}

function chromeStorageAdapter(): StorageAdapter | null {
  const api = (globalThis as { chrome?: typeof chrome }).chrome;
  if (api?.storage?.local) {
    return {
      get: (keys) => api.storage.local.get(keys) as Promise<Record<string, unknown>>,
      set: (values) => api.storage.local.set(values),
    };
  }
  return null;
}

const memoryStore = new Map<string, unknown>();
const memoryAdapter: StorageAdapter = {
  get: async (keys) => {
    const out: Record<string, unknown> = {};
    for (const k of keys) if (memoryStore.has(k)) out[k] = memoryStore.get(k);
    return out;
  },
  set: async (values) => {
    for (const [k, v] of Object.entries(values)) memoryStore.set(k, v);
  },
};

let adapterOverride: StorageAdapter | null = null;
/** Test hook: inject a fake storage adapter. */
export function setStorageAdapter(a: StorageAdapter | null): void {
  adapterOverride = a;
}
function adapter(): StorageAdapter {
  return adapterOverride ?? chromeStorageAdapter() ?? memoryAdapter;
}

// ---------- Pure helpers ----------

export function normalizeDialect(raw: unknown): DialectName {
  const s = String(raw ?? "").trim().toLowerCase();
  for (const d of DIALECTS) if (d.toLowerCase() === s) return d;
  return DEFAULT_SETTINGS.dialect;
}

export function normalizeWord(w: string): string {
  return w.trim().replace(/\s+/g, " ");
}

export function normalizeDictionary(words: unknown): string[] {
  if (!Array.isArray(words)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const n = normalizeWord(String(w));
    const key = n.toLowerCase();
    if (n && !seen.has(key)) {
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}

export function addDictionaryWord(dictionary: string[], word: string): string[] {
  return normalizeDictionary([...dictionary, word]);
}

export function removeDictionaryWord(dictionary: string[], word: string): string[] {
  const key = normalizeWord(word).toLowerCase();
  return dictionary.filter((w) => w.toLowerCase() !== key);
}

export function normalizeHosts(hosts: unknown): string[] {
  if (!Array.isArray(hosts)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of hosts) {
    const n = String(h).trim().toLowerCase().replace(/^www\./, "");
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, "");
}

export function isHostPaused(pausedHosts: string[], host: string): boolean {
  const h = normalizeHost(host);
  return pausedHosts.some((p) => normalizeHost(p) === h);
}

export function togglePausedHost(pausedHosts: string[], host: string): string[] {
  const h = normalizeHost(host);
  if (isHostPaused(pausedHosts, h)) {
    return pausedHosts.filter((p) => normalizeHost(p) !== h);
  }
  return [...pausedHosts, h];
}

// ---------- chrome.storage-backed IO ----------

const STORAGE_KEY = "openGrammarly";

export async function loadSettings(): Promise<Settings> {
  const raw = await adapter().get([STORAGE_KEY]);
  const stored = (raw[STORAGE_KEY] ?? {}) as Partial<Settings>;
  return {
    dialect: normalizeDialect(stored.dialect),
    dictionary: normalizeDictionary(stored.dictionary),
    pausedHosts: normalizeHosts(stored.pausedHosts),
    enabled: stored.enabled !== false,
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next: Settings = {
    dialect: patch.dialect !== undefined ? normalizeDialect(patch.dialect) : current.dialect,
    dictionary: patch.dictionary !== undefined ? normalizeDictionary(patch.dictionary) : current.dictionary,
    pausedHosts: patch.pausedHosts !== undefined ? normalizeHosts(patch.pausedHosts) : current.pausedHosts,
    enabled: patch.enabled !== undefined ? patch.enabled : current.enabled,
  };
  await adapter().set({ [STORAGE_KEY]: next });
  return next;
}
