/** Aturan input — cerminan aturan backend (auth.schemas.ts). Backend tetap sumber kebenaran. */

export interface PasswordRule {
  id: string;
  label: string;
  ok: boolean;
}

export function passwordRules(pw: string): PasswordRule[] {
  return [
    { id: "len", label: "Minimal 10 karakter", ok: pw.length >= 10 },
    { id: "lower", label: "Ada huruf kecil", ok: /[a-z]/.test(pw) },
    { id: "upper", label: "Ada huruf besar", ok: /[A-Z]/.test(pw) },
    { id: "digit", label: "Ada angka", ok: /[0-9]/.test(pw) },
  ];
}

export const passwordValid = (pw: string) => pw.length <= 128 && passwordRules(pw).every((r) => r.ok);
export const emailValid = (e: string) => /^\S+@\S+\.\S+$/.test(e.trim()) && e.length <= 254;
export const usernameValid = (u: string) => /^[a-z0-9_]{3,30}$/.test(u);

/** Saran username dari nama tampilan: "Ham Pa" → "ham_pa". */
export function suggestUsername(displayName: string): string {
  const s = displayName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
  return s.length >= 3 ? s : (s + "_user").slice(0, 30);
}

/** Hanya path internal yang boleh jadi tujuan redirect (cegah open redirect). */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
