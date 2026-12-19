import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(10, "Password minimal 10 karakter")
  .max(128)
  .regex(/[a-z]/, "Harus ada huruf kecil")
  .regex(/[A-Z]/, "Harus ada huruf besar")
  .regex(/[0-9]/, "Harus ada angka");

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,30}$/, "Username 3-30 karakter: huruf kecil, angka, underscore"),
  displayName: z.string().trim().min(1).max(60),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const emailSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
export const idParam = z.object({ id: z.string().min(1).max(40) });
