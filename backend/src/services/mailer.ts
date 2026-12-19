import nodemailer from "nodemailer";
import { env } from "../config/env";
import { logger } from "../config/logger";

const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

export async function sendMail(to: string, subject: string, text: string) {
  if (!transporter) {
    // Tanpa SMTP (development): cetak isi email supaya tautan bisa disalin dari log.
    logger.info({ to, subject, text }, "📧 [mail disabled] email tidak dikirim");
    return;
  }
  try {
    await transporter.sendMail({ from: env.MAIL_FROM, to, subject, text });
  } catch (err) {
    logger.error({ err: (err as Error).message, to }, "gagal mengirim email");
  }
}
