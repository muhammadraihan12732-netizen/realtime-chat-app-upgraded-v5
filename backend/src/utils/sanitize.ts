/**
 * Utilitas sanitasi & deteksi payload berbahaya untuk lapisan pertahanan tambahan.
 * Bersifat murni (tanpa I/O) sehingga mudah diuji dan dipakai ulang oleh middleware.
 */

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export type InjectionKind =
  | "xss"
  | "sql"
  | "nosql"
  | "path_traversal"
  | "template"
  | "header_injection"
  | "null_byte";

const INJECTION_SIGNATURES: Array<{ kind: InjectionKind; pattern: RegExp }> = [
  { kind: "null_byte", pattern: /\u0000|%00/i },
  {
    kind: "xss",
    pattern:
      /<\s*\/?\s*(?:script|iframe|object|embed|style|link|meta)\b|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on(?:error|load|click|mouseover|focus|submit|toggle)\s*=|<\s*svg\b[^>]*\bon\w+\s*=/i,
  },
  {
    kind: "sql",
    pattern:
      /(?:^|[\s'";()])(?:union\s+(?:all\s+)?select\b|select\s+[\w*,\s().`"]+\s+from\s+[\w".`]+|insert\s+into\s+[\w".`]+|drop\s+(?:table|database|schema)\s+[\w".`]+|alter\s+table\s+[\w".`]+|truncate\s+table\s+[\w".`]+|delete\s+from\s+[\w".`]+|update\s+[\w".`]+\s+set\s+[\w".`]+|xp_cmdshell\b|pg_sleep\s*\(|benchmark\s*\(|waitfor\s+delay\b)|(?:'|")\s*(?:or|and)\s+(?:'?\d+'?\s*=\s*'?\d+'?|true|false)\b|;\s*(?:--|#|\/\*)/i,
  },
  {
    kind: "nosql",
    pattern: /"\s*\$where\b|"\s*\$ne\b|\{\s*"?\$(?:gt|gte|lt|lte|regex|where|exists|in)\b\s*:|"\s*\$regex\b/i,
  },
  {
    kind: "path_traversal",
    pattern: /(?:^|[\\/])\.\.(?:[\\/]|$)|%2e%2e(?:%2f|%5c)|\.\.%2f|%2e%2e\//i,
  },
  {
    kind: "template",
    pattern: /\{\{\s*[\s\S]{0,80}?\s*\}\}|\$\{\s*(?:process|global|require|module|constructor|__proto__|env)\b|<%=?[\s\S]{0,80}?%>/i,
  },
  {
    kind: "header_injection",
    pattern: /\r\n\s*(?:set-cookie|location|content-length|content-type)\s*:/i,
  },
];

/** Buang karakter kontrol (kecuali newline/tab sudah termasuk di regex) dari teks. */
export function stripControlChars(input: string): string {
  return input.replace(CONTROL_CHARS_RE, "");
}

/** Escape entitas HTML untuk konteks teks/atribut (bukan pengganti sanitasi konteks khusus). */
export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);
}

/** Bersihkan teks biasa: buang karakter kontrol, rapikan spasi berlebih, potong ke batas aman. */
export function sanitizePlainText(input: string, maxLength = 500): string {
  if (!input) return "";
  const cleaned = stripControlChars(input).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trimEnd() : cleaned;
}

/** Nama berkas aman: tanpa komponen path, tanpa karakter aneh, tanpa titik di awal. */
export function sanitizeFileName(input: string, maxLength = 120): string {
  const base = (input || "").split(/[\\/]/).pop() ?? "";
  const cleaned = stripControlChars(base)
    .replace(/[^A-Za-z0-9._ -]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim();
  const safe = cleaned.slice(0, maxLength).trim();
  return safe.length > 0 ? safe : "file";
}

/** Daftar jenis pola berbahaya yang terdeteksi dalam satu string. */
export function detectInjection(value: string): InjectionKind[] {
  if (!value) return [];
  const found: InjectionKind[] = [];
  for (const { kind, pattern } of INJECTION_SIGNATURES) {
    if (pattern.test(value)) found.push(kind);
  }
  return found;
}

export interface InspectOptions {
  maxStringLength?: number;
  maxDepth?: number;
  maxKeys?: number;
  maxArrayLength?: number;
  maxViolations?: number;
  maxNodes?: number;
}

export interface InspectionViolation {
  /** Path bergaya JSON, mis. "body.q" atau "query.types[0]". */
  path: string;
  reason: "suspicious_content" | "string_too_long" | "too_deep" | "too_many_keys" | "array_too_long" | "prototype_pollution" | "unsupported_type";
  detail?: string;
}

const DEFAULT_OPTIONS: Required<InspectOptions> = {
  maxStringLength: 2_000,
  maxDepth: 8,
  maxKeys: 100,
  maxArrayLength: 200,
  maxViolations: 12,
  maxNodes: 2_000,
};

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Telusuri struktur query/body secara rekursif dan kumpulkan pelanggaran.
 * Tidak memutasi input. Berhenti lebih awal setelah `maxViolations` atau `maxNodes`.
 */
export function inspectPayload(payload: unknown, options: InspectOptions = {}): InspectionViolation[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const violations: InspectionViolation[] = [];
  const seen = new WeakSet<object>();
  let visited = 0;

  const add = (violation: InspectionViolation) => {
    if (violations.length < opts.maxViolations) violations.push(violation);
  };

  const walk = (value: unknown, path: string, depth: number): void => {
    if (violations.length >= opts.maxViolations || visited >= opts.maxNodes) return;
    visited += 1;

    if (value === null || value === undefined) return;
    const valueType = typeof value;

    if (valueType === "string") {
      const str = value as string;
      if (str.length > opts.maxStringLength) {
        add({ path, reason: "string_too_long", detail: `${str.length} > ${opts.maxStringLength}` });
      }
      const detected = detectInjection(str.slice(0, 8_000));
      if (detected.length > 0) {
        add({ path, reason: "suspicious_content", detail: detected.join(",") });
      }
      return;
    }
    if (valueType === "number" || valueType === "boolean") return;
    if (valueType === "bigint" || valueType === "symbol" || valueType === "function") {
      add({ path, reason: "unsupported_type", detail: valueType });
      return;
    }

    // Objek / array
    const obj = value as object;
    if (seen.has(obj)) {
      add({ path, reason: "unsupported_type", detail: "circular_reference" });
      return;
    }
    seen.add(obj);

    if (depth >= opts.maxDepth) {
      add({ path, reason: "too_deep", detail: `depth > ${opts.maxDepth}` });
      return;
    }

    if (Array.isArray(value)) {
      if (value.length > opts.maxArrayLength) {
        add({ path, reason: "array_too_long", detail: `${value.length} > ${opts.maxArrayLength}` });
      }
      const limit = Math.min(value.length, opts.maxArrayLength);
      for (let i = 0; i < limit; i += 1) walk(value[i], `${path}[${i}]`, depth + 1);
      return;
    }

    const keys = Object.keys(obj as Record<string, unknown>);
    if (keys.length > opts.maxKeys) {
      add({ path, reason: "too_many_keys", detail: `${keys.length} > ${opts.maxKeys}` });
    }
    for (const key of keys.slice(0, opts.maxKeys)) {
      if (FORBIDDEN_KEYS.has(key)) {
        add({ path: `${path}.${key}`, reason: "prototype_pollution" });
        continue;
      }
      // Operator ala NoSQL/Mongo ($ne, $gt, $where, ...) tidak punya tempat di payload API ini.
      if (key.startsWith("$")) {
        add({ path: `${path}.${key}`, reason: "suspicious_content", detail: "nosql" });
        continue;
      }
      if (key.length > opts.maxStringLength) {
        add({ path: `${path}.(key)`, reason: "string_too_long" });
        continue;
      }
      // Kunci juga bisa memuat payload (mis. nama field aneh pada objek dinamis).
      const keyFindings = detectInjection(key);
      if (keyFindings.length > 0) add({ path: `${path}.(key)`, reason: "suspicious_content", detail: keyFindings.join(",") });
      walk((obj as Record<string, unknown>)[key], `${path}.${key}`, depth + 1);
    }
  };

  walk(payload, "payload", 0);
  return violations;
}
