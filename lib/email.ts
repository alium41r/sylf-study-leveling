/**
 * Email Dispatch Engine
 * Supports Gmail SMTP (Nodemailer), Resend API, and development console logging.
 *
 * Production fails closed: without a configured provider nothing is logged or
 * reported as sent, so one-time codes and verification links never reach stdout.
 */

import "server-only";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import addressparser from "nodemailer/lib/addressparser";
import { buildWaitlistWelcomeEmail } from "@/lib/emails/waitlist-welcome";

export type EmailResult = { sent: boolean; provider: string; error?: string };

/** Escapes text for safe interpolation into HTML element content and quoted attributes. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  requireTLS?: boolean;
}

function readSmtpConfig(): { user?: string; pass?: string; host: string; port: number } {
  return {
    user: process.env.SMTP_USER || process.env.GMAIL_USER,
    pass: process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD,
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 465,
  };
}

// One pooled transport per distinct SMTP configuration, shared by every send.
const transportCache = new Map<string, Transporter>();

function getSmtpTransport(config: SmtpConfig): Transporter {
  const key = JSON.stringify([config.host, config.port, config.user, config.pass, Boolean(config.requireTLS)]);
  let transport = transportCache.get(key);
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      ...(config.requireTLS ? { requireTLS: true } : {}),
      pool: true,
      auth: { user: config.user, pass: config.pass },
    });
    transportCache.set(key, transport);
  }
  return transport;
}

export function resetEmailTransportCacheForTests(): void {
  transportCache.clear();
}

interface DispatchMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Overrides the default sender; otherwise EMAIL_FROM or a provider-appropriate default is used. */
  fromName?: string;
}

interface DispatchOptions {
  /** Short label for log lines; never put codes or links in it. */
  label: string;
  /** Development-only preview, called when no provider is configured outside production. */
  devPreview?: () => void;
}

/**
 * Sends one message through SMTP, else Resend. With neither configured it fails
 * closed in production and only calls `devPreview` elsewhere.
 */
async function dispatchEmail(message: DispatchMessage, options: DispatchOptions): Promise<EmailResult> {
  const smtp = readSmtpConfig();
  const resendApiKey = process.env.RESEND_API_KEY;
  const fromName = message.fromName ?? "Sylf";
  const fromEmail = process.env.EMAIL_FROM || (smtp.user ? `"${fromName}" <${smtp.user}>` : `${fromName} <onboarding@resend.dev>`);

  if (smtp.user && smtp.pass) {
    try {
      await getSmtpTransport({ host: smtp.host, port: smtp.port, user: smtp.user, pass: smtp.pass }).sendMail({
        from: fromEmail,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      console.log(`✅ [EMAIL DISPATCH] ${options.label} sent via SMTP`);
      return { sent: true, provider: "smtp" };
    } catch (err: unknown) {
      console.error(`❌ [SMTP DISPATCH ERROR] ${options.label}:`, err instanceof Error ? err.message : "send failed");
      return { sent: false, provider: "smtp", error: err instanceof Error ? err.message : "Send failed." };
    }
  }

  if (resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: fromEmail, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        console.error(`Resend Email Error (${options.label}):`, errorData);
        return { sent: false, provider: "resend", error: errorData?.message || "Failed to send email" };
      }
      console.log(`✅ [EMAIL DISPATCH] ${options.label} sent via Resend`);
      return { sent: true, provider: "resend" };
    } catch (err: unknown) {
      console.error(`Email Dispatch Error (${options.label}):`, err instanceof Error ? err.message : "send failed");
      return { sent: false, provider: "resend", error: err instanceof Error ? err.message : "Send failed." };
    }
  }

  if (process.env.NODE_ENV === "production") {
    console.error(`[EMAIL DISPATCH] No email provider is configured; ${options.label} was not sent.`);
    return { sent: false, provider: "configuration", error: "No email provider is configured." };
  }
  if (options.devPreview) {
    options.devPreview();
    return { sent: true, provider: "console_dev" };
  }
  console.log(`[EMAIL DISPATCH - SYLF] No provider is configured, so ${options.label} was not sent.`);
  return { sent: false, provider: "console_dev" };
}

export interface SendVerificationEmailParams {
  to: string;
  name?: string | null;
  verificationUrl: string;
}

export async function sendVerificationEmail({
  to,
  name,
  verificationUrl,
}: SendVerificationEmailParams): Promise<EmailResult> {
  const recipientName = name || "Scholar";
  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(verificationUrl);

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Inter, -apple-system, sans-serif; background-color: #06080F; color: #E2E8F0; margin: 0; padding: 40px 20px; }
          .card { max-width: 540px; margin: 0 auto; background-color: #0B0E18; border: 1px solid #1E2640; border-radius: 12px; padding: 36px; box-shadow: 0 10px 30px rgba(0,0,0,0.7); }
          .header { text-align: center; margin-bottom: 28px; }
          .tag { font-size: 11px; font-weight: 700; letter-spacing: 0.2em; color: #818CF8; text-transform: uppercase; margin-bottom: 8px; }
          .title { font-size: 24px; font-weight: 800; text-transform: uppercase; color: #FFFFFF; letter-spacing: 0.05em; margin: 0; }
          .body-text { font-size: 14px; line-height: 1.6; color: #94A3B8; margin: 20px 0; text-align: center; }
          .btn-container { text-align: center; margin: 32px 0; }
          .btn { display: inline-block; background: linear-gradient(135deg, #6366F1 0%, #A855F7 100%); color: #FFFFFF; text-decoration: none; font-weight: 700; font-size: 14px; letter-spacing: 0.1em; text-transform: uppercase; padding: 14px 32px; border-radius: 6px; box-shadow: 0 0 20px rgba(124, 58, 237, 0.4); }
          .footer { text-align: center; font-size: 11px; color: #64748B; margin-top: 30px; border-top: 1px solid #1E2640; padding-top: 20px; }
          .code-box { background: #06080F; border: 1px solid #1E2640; border-radius: 6px; padding: 10px; font-family: monospace; font-size: 11px; color: #818CF8; word-break: break-all; margin-top: 16px; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div class="tag">SYLF • SECURITY PROTOCOL</div>
            <h1 class="title">Verify Scholar Identity</h1>
          </div>
          <p class="body-text">
            Greetings, <strong>${safeName}</strong>.<br/>
            An authentication request has been initialized for this email. Click the button below to confirm your Scholar identity and unlock system rankings.
          </p>
          <div class="btn-container">
            <a href="${safeUrl}" class="btn">CONFIRM IDENTITY</a>
          </div>
          <p class="body-text" style="font-size: 12px; margin-bottom: 4px;">
            If the button does not work, copy and paste this verification link into your browser:
          </p>
          <div class="code-box">${safeUrl}</div>
          <div class="footer">
            SYLF • Solo Leveling Study Platform<br/>
            If you did not initiate this request, you may safely ignore this message.
          </div>
        </div>
      </body>
    </html>
  `;

  return dispatchEmail(
    {
      to,
      subject: "Verify Your Scholar Account - Sylf",
      text: `Greetings ${recipientName},\n\nPlease verify your scholar account by visiting this link:\n${verificationUrl}\n\nSylf`,
      html: htmlContent,
    },
    {
      label: "Verification email",
      devPreview: () => {
        console.log("\n=======================================================");
        console.log("📨 [EMAIL DISPATCH - SYLF]");
        console.log(`Recipient: ${to}`);
        console.log(`Verification URL: ${verificationUrl}`);
        console.log("To send real emails to inboxes, add SMTP_USER & SMTP_PASS (Gmail) or RESEND_API_KEY to your .env file.");
        console.log("=======================================================\n");
      },
    },
  );
}

export interface SendSecurityOtpParams {
  to: string;
  name?: string | null;
  code: string;
  action: "RESET_PROGRESS" | "DELETE_ACCOUNT" | "CHANGE_EMAIL";
}

export async function sendSecurityOtpEmail({
  to,
  name,
  code,
  action,
}: SendSecurityOtpParams): Promise<EmailResult> {
  const recipientName = name || "Scholar";
  const safeName = escapeHtml(recipientName);
  const isDelete = action === "DELETE_ACCOUNT";
  const isEmailChange = action === "CHANGE_EMAIL";
  const actionTitle = isEmailChange ? "Change Your Email Address" : isDelete ? "Permanent Account Deletion" : "Reset Hunter Progress";
  const actionDesc = isEmailChange
    ? "A request has been made to change the email address on your Sylf account. Only use this code if it was you."
    : isDelete
    ? "A request has been initialized to PERMANENTLY ERASE your Scholar account and all associated study logs, quests, and rankings."
    : "A request has been initialized to reset your Hunter level, rank, and study progression back to Level 1.";

  const subject = isEmailChange
    ? "Email Change Security Code - Sylf"
    : isDelete
    ? "Account Deletion Security Code - Sylf"
    : "Reset Progress Security Code - Sylf";



  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: "Inter", -apple-system, sans-serif; background-color: #06080F; color: #E2E8F0; margin: 0; padding: 40px 20px; }
          .card { max-width: 520px; margin: 0 auto; background-color: #0B0E18; border: 1px solid ${isDelete ? "#7F1D1D" : "#1E2640"}; border-radius: 12px; padding: 36px; box-shadow: 0 10px 30px rgba(0,0,0,0.7); }
          .header { text-align: center; margin-bottom: 24px; }
          .tag { font-size: 11px; font-weight: 700; letter-spacing: 0.2em; color: ${isDelete ? "#EF4444" : "#818CF8"}; text-transform: uppercase; margin-bottom: 8px; }
          .title { font-size: 22px; font-weight: 800; text-transform: uppercase; color: #FFFFFF; letter-spacing: 0.05em; margin: 0; }
          .body-text { font-size: 14px; line-height: 1.6; color: #94A3B8; margin: 16px 0; text-align: center; }
          .otp-container { text-align: center; margin: 28px 0; }
          .otp-code { display: inline-block; background-color: #06080F; border: 2px solid ${isDelete ? "#EF4444" : "#6366F1"}; color: #FFFFFF; font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.35em; padding: 14px 28px; border-radius: 8px; box-shadow: 0 0 25px ${isDelete ? "rgba(239,68,68,0.3)" : "rgba(99,102,241,0.3)"}; }
          .expiry { font-size: 12px; color: #64748B; text-align: center; margin-top: 10px; }
          .footer { text-align: center; font-size: 11px; color: #64748B; margin-top: 28px; border-top: 1px solid #1E2640; padding-top: 20px; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div class="tag">SYLF • DANGER ZONE PROTOCOL</div>
            <h1 class="title">${escapeHtml(actionTitle)}</h1>
          </div>
          <p class="body-text">
            Greetings, <strong>${safeName}</strong>.<br/>
            ${escapeHtml(actionDesc)}
          </p>
          <div class="otp-container">
            <div class="otp-code">${escapeHtml(code)}</div>
            <div class="expiry">Expires in 10 minutes. Do not share this code with anyone.</div>
          </div>
          <div class="footer">
            SYLF • Solo Leveling Study Platform<br/>
            If you did not initiate this action, please secure your account immediately.
          </div>
        </div>
      </body>
    </html>
  `;

  return dispatchEmail(
    {
      to,
      subject,
      text: `Greetings ${recipientName},\n\n${actionDesc}\n\nYour Verification Code: ${code}\n\nThis code will expire in 10 minutes.\n\nSylf`,
      html: htmlContent,
      fromName: "Sylf Security",
    },
    {
      label: `Security code (${action})`,
      devPreview: () => {
        console.log("\n=======================================================");
        console.log(`🔐 [SECURITY OTP DISPATCH - ${action}]`);
        console.log(`Recipient: ${to}`);
        console.log(`Verification Code: ${code}`);
        console.log("Expires in: 10 minutes");
        console.log("=======================================================\n");
      },
    },
  );
}

// ─── Waitlist Welcome / Thank-You ──────────────────────────────

export interface SendWaitlistWelcomeParams {
  to: string;
  name?: string | null;
  queuePosition: number;
  referralCode: string;
  targetExam?: string | null;
}

/** Confirms a new signup; existing entries never receive duplicate confirmations. */
export async function sendWaitlistWelcomeEmail(
  params: SendWaitlistWelcomeParams,
): Promise<{ sent: boolean; provider: string; error?: string }> {
  const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;
  const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
  const smtpPort = Number(process.env.SMTP_PORT) || 465;
  const resendApiKey = process.env.RESEND_API_KEY;
  const preference = process.env.WAITLIST_EMAIL_PROVIDER || "auto";
  if (!["auto", "smtp", "resend"].includes(preference)) {
    return { sent: false, provider: "configuration", error: "WAITLIST_EMAIL_PROVIDER must be auto, smtp or resend." };
  }

  // Preserve existing SMTP precedence unless an operator explicitly selects Resend.
  const provider = preference === "auto"
    ? (smtpUser && smtpPass ? "smtp" : resendApiKey ? "resend" : "console_dev")
    : preference;
  const configuredFrom = process.env.WAITLIST_EMAIL_FROM?.trim() || process.env.EMAIL_FROM?.trim();
  const fromEmail = configuredFrom || (provider === "smtp" && smtpUser ? `Sylf <${smtpUser}>` : "");
  const replyTo = process.env.WAITLIST_EMAIL_REPLY_TO?.trim() || process.env.EMAIL_REPLY_TO?.trim();
  const { subject, text, html } = buildWaitlistWelcomeEmail(params);

  if (provider === "console_dev") {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, provider: "configuration", error: "No waitlist email provider is configured." };
    }
    console.info("[Waitlist email] Development preview (not delivered):", { subject, text });
    return { sent: true, provider: "console_dev" };
  }

  if ((provider === "smtp" && (!smtpUser || !smtpPass)) || (provider === "resend" && !resendApiKey)) {
    return { sent: false, provider, error: `Missing credentials for the selected ${provider} provider.` };
  }

  // Parse a single real sender. The Resend testing domain is not a production sender.
  const addresses = addressparser(fromEmail);
  const fromAddress = addresses.length === 1 && "address" in addresses[0] ? addresses[0].address : "";
  if (!fromAddress || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromAddress) || /[\r\n]/.test(fromEmail)) {
    return { sent: false, provider, error: "Set WAITLIST_EMAIL_FROM (or EMAIL_FROM) to a single sender address authorized by your email provider." };
  }
  const senderDomain = fromAddress.split("@")[1].toLowerCase();
  if (provider === "resend" && ["resend.dev", "gmail.com", "googlemail.com"].includes(senderDomain)) {
    return { sent: false, provider, error: "Resend requires WAITLIST_EMAIL_FROM (or EMAIL_FROM) on your own verified sending domain." };
  }
  if (provider === "smtp" && smtpHost.toLowerCase() === "smtp.gmail.com" &&
      /@(gmail|googlemail)\.com$/i.test(smtpUser!) && fromAddress.toLowerCase() !== smtpUser!.toLowerCase()) {
    return { sent: false, provider, error: "Personal Gmail SMTP must use its authenticated account as EMAIL_FROM. Use a verified-domain provider for a Sylf domain sender." };
  }

  const headers = { "Auto-Submitted": "auto-generated" };
  try {
    if (provider === "smtp") {
      const result = await getSmtpTransport({
        host: smtpHost, port: smtpPort, user: smtpUser!, pass: smtpPass!, requireTLS: true,
      }).sendMail({
        from: fromEmail, to: params.to, replyTo, subject, text, html, headers,
      });
      // SMTP acceptance is not evidence of Gmail inbox placement.
      if (!result.accepted?.length) {
        return { sent: false, provider, error: "SMTP did not accept the waitlist recipient." };
      }
      console.info("[Waitlist email] Accepted by SMTP:", { messageId: result.messageId });
    } else {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail, to: [params.to], reply_to: replyTo, subject, text, html, headers,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        return { sent: false, provider, error: result?.message || "Resend did not accept the email." };
      }
      console.info("[Waitlist email] Accepted by Resend:", { messageId: result.id });
    }
    return { sent: true, provider };
  } catch (error: unknown) {
    return { sent: false, provider, error: error instanceof Error ? error.message : "Email dispatch failed." };
  }
}

/** Sends one plain security message through whichever provider is configured. With neither, it says so in the server log and keeps the link or address out of it. */
async function sendSecurityNotice({ to, subject, text }: { to: string; subject: string; text: string }): Promise<EmailResult> {
  const html = text.split("\n\n").map((part) => `<p>${escapeHtml(part)}</p>`).join("");
  return dispatchEmail({ to, subject, text, html, fromName: "Sylf Security" }, { label: subject });
}

const maskEmail = (email: string) => { const [name, domain] = email.split("@"); return `${name.slice(0, 1)}***@${domain}`; };

/** Goes to the old address, after a change, so a stolen session cannot move an account quietly. */
export async function sendEmailChangedNotice({ to, name, newEmail }: { to: string; name?: string | null; newEmail: string }) {
  return sendSecurityNotice({ to, subject: "Your Sylf email address was changed", text: `Hello ${name || "Scholar"},\n\nThe email address on your Sylf account was changed to ${maskEmail(newEmail)}.\n\nIf this was you, there is nothing to do. If it wasn't, sign in and change your password now, then contact support.` });
}

export async function sendPasswordResetEmail({ to, name, url }: { to: string; name?: string | null; url: string }) {
  return sendSecurityNotice({ to, subject: "Reset your Sylf password", text: `Hello ${name || "Scholar"},\n\nUse this link to choose a new password. It works once, for 30 minutes:\n\n${url}\n\nIf you didn't ask for this, you can ignore this message. Your password has not changed.` });
}

/** After a reset, so someone who did not ask for it finds out at once. */
export async function sendPasswordChangedNotice({ to, name }: { to: string; name?: string | null }) {
  return sendSecurityNotice({ to, subject: "Your Sylf password was changed", text: `Hello ${name || "Scholar"},\n\nThe password on your Sylf account was just changed with a reset link, and every device was signed out.\n\nIf this was you, there is nothing to do. If it wasn't, ask for a new reset link now and contact support.` });
}
