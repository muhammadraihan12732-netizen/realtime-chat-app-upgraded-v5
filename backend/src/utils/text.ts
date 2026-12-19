/** Hapus null byte & karakter kontrol (kecuali \n dan \t), rapikan spasi tepi. */
export function sanitizeText(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export function extractMentions(content: string): string[] {
  const set = new Set<string>();
  for (const m of content.matchAll(/(?:^|\s)@([a-zA-Z0-9_]{3,30})\b/g)) set.add(m[1].toLowerCase());
  return [...set].slice(0, 20);
}

export const snippet = (s: string | null | undefined, n = 80) =>
  !s ? "" : s.length > n ? `${s.slice(0, n - 1)}…` : s;

const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|⃣|\p{Regional_Indicator}){1,12}$/u;
export const isEmoji = (s: string) => s.length <= 32 && EMOJI_RE.test(s);
