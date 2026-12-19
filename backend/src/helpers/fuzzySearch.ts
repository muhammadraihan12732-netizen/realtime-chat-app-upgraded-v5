/**
 * Pencarian fuzzy multi-bidang yang deterministik dan bebas dependensi.
 * Dipakai oleh modul insights untuk memberi peringkat hasil tanpa membocorkan
 * query mentah ke log, cache, atau event queue.
 */

export interface WeightedSearchField {
  /** Nama bidang, dipakai untuk label "matchedFields". */
  name: string;
  value?: string | null;
  /** Bobot relatif; default 1. */
  weight?: number;
}

export interface FuzzyScoreResult {
  score: number;
  matchedFields: string[];
  matchedTerms: number;
  totalTerms: number;
  exactPhrase: boolean;
}

const DIACRITICS_RE = /[\u0300-\u036f]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;

/** Normalisasi teks: NFKD, buang diakritik, huruf kecil, spasi tunggal, tanpa karakter kontrol. */
export function normalizeSearchText(input: string): string {
  if (!input) return "";
  return input
    .normalize("NFKD")
    .replace(DIACRITICS_RE, "")
    .toLowerCase()
    .replace(CONTROL_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pecah query menjadi token unik (maks 8) agar biaya pencarian tetap terbatas. */
export function tokenizeSearchQuery(query: string, maxTerms = 8): string[] {
  const terms = normalizeSearchText(query)
    .split(" ")
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
  return [...new Set(terms)].slice(0, Math.max(1, maxTerms));
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle || needle.length > haystack.length) return false;
  let cursor = 0;
  for (let i = 0; i < haystack.length && cursor < needle.length; i += 1) {
    if (haystack[i] === needle[cursor]) cursor += 1;
  }
  return cursor === needle.length;
}

/**
 * Skor satu term terhadap satu bidang (0..1).
 * Urutan: exact > prefix > word-prefix > substring > subsequence.
 */
export function scoreField(term: string, rawField: string | null | undefined): number {
  if (!term || !rawField) return 0;
  const field = normalizeSearchText(rawField);
  if (!field) return 0;
  if (field === term) return 1;
  if (field.startsWith(term)) return 0.9;

  // Cocok di awal kata (mis. "chat" pada "tim chat ops").
  const boundaryIndex = field.indexOf(` ${term}`);
  if (boundaryIndex >= 0) return 0.8;

  // Cocok di tengah kata.
  if (field.includes(term)) return 0.62;

  // Fuzzy fallback: huruf query muncul berurutan, dengan penalti panjang bidang.
  if (term.length >= 3 && isSubsequence(term, field)) {
    const density = Math.min(1, term.length / Math.max(1, field.length));
    return 0.28 + density * 0.18;
  }
  return 0;
}

/**
 * Skor gabungan seluruh term terhadap kumpulan bidang berbobot.
 * Semua term harus cocok pada setidaknya satu bidang untuk mendapat skor penuh;
 * kecocokan parsial tetap dikembalikan dengan penalti agar berguna sebagai fallback.
 */
export function fuzzyScore(query: string, fields: WeightedSearchField[]): FuzzyScoreResult {
  const terms = tokenizeSearchQuery(query);
  const usableFields = fields.filter((field): field is Required<Pick<WeightedSearchField, "name" | "value">> & WeightedSearchField => Boolean(field.value && field.value.trim()));
  if (terms.length === 0 || usableFields.length === 0) {
    return { score: 0, matchedFields: [], matchedTerms: 0, totalTerms: terms.length, exactPhrase: false };
  }

  const matchedFieldSet = new Set<string>();
  let matchedTerms = 0;
  let scoreSum = 0;

  for (const term of terms) {
    let bestWeighted = 0;
    let bestFields: string[] = [];
    for (const field of usableFields) {
      const weight = typeof field.weight === "number" && field.weight > 0 ? field.weight : 1;
      const raw = scoreField(term, String(field.value));
      if (raw <= 0) continue;
      const weighted = raw * weight;
      if (weighted > bestWeighted + 1e-9) {
        bestWeighted = weighted;
        bestFields = [field.name];
      } else if (Math.abs(weighted - bestWeighted) <= 1e-9 && bestFields.length > 0) {
        bestFields.push(field.name);
      }
    }
    if (bestWeighted > 0) {
      matchedTerms += 1;
      scoreSum += Math.min(1.3, bestWeighted);
      for (const name of bestFields) matchedFieldSet.add(name);
    }
  }

  if (matchedTerms === 0) {
    return { score: 0, matchedFields: [], matchedTerms: 0, totalTerms: terms.length, exactPhrase: false };
  }

  const phrase = normalizeSearchText(query);
  const exactPhrase =
    phrase.length >= 3 &&
    usableFields.some((field) => normalizeSearchText(String(field.value)).includes(phrase));

  const coverage = matchedTerms / terms.length;
  const base = Math.min(1.25, scoreSum / terms.length);
  const penalty = coverage === 1 ? 1 : 0.45;
  const bonus = exactPhrase ? 0.06 : 0;
  const score = Math.min(1.3, base * penalty + bonus);

  return {
    score: Number(score.toFixed(4)),
    matchedFields: [...matchedFieldSet].slice(0, 6),
    matchedTerms,
    totalTerms: terms.length,
    exactPhrase,
  };
}

/** Potongan teks di sekitar kecocokan pertama; aman untuk ditampilkan sebagai teks biasa. */
export function makeSnippet(text: string | null | undefined, query: string, radius = 64, maxLength = 180): string {
  if (!text) return "";
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLength) return clean;

  const lower = clean.toLowerCase();
  const terms = tokenizeSearchQuery(query);
  const needle = normalizeSearchText(query);
  let index = needle ? lower.indexOf(needle) : -1;
  if (index < 0) {
    for (const term of terms) {
      const found = lower.indexOf(term);
      if (found >= 0 && (index < 0 || found < index)) index = found;
    }
  }
  if (index < 0) return `${clean.slice(0, maxLength - 1).trimEnd()}…`;

  const start = Math.max(0, index - radius);
  const end = Math.min(clean.length, index + radius + Math.max(1, needle.length));
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const slice = clean.slice(start, end).trim();
  const budget = Math.max(20, maxLength - prefix.length - suffix.length);
  return `${prefix}${slice.length > budget ? slice.slice(0, budget) : slice}${suffix}`;
}
