/**
 * Email Service
 * Priority:
 *   1. SendGrid (env: SENDGRID_API_KEY + SENDGRID_FROM_EMAIL)
 *   2. SMTP (configured in system settings via smtp_config)
 * Falls back gracefully when neither is configured.
 */
import nodemailer from "nodemailer";
import sgMail from "@sendgrid/mail";
import { getSettingByKey } from "../db";
import { isExternalEffectBlocked, externalEffectBlockedMessage } from "../_core/staging";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

/** Get SMTP config from system settings */
async function getSmtpConfig(): Promise<SmtpConfig | null> {
  try {
    const setting = await getSettingByKey("smtp_config");
    if (!setting?.value) return null;
    const config = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value;
    if (!config?.host || !config?.user || !config?.pass) return null;
    return {
      host: config.host,
      port: Number(config.port) || 587,
      secure: config.secure === true || config.port === 465,
      user: config.user,
      pass: config.pass,
      from: config.from || config.user,
    };
  } catch {
    return null;
  }
}

async function sendWithSmtp(
  opts: { to: string; subject: string; html: string; text?: string },
  config: SmtpConfig,
): Promise<{ success: boolean; error?: string }> {
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
    });

    await transporter.sendMail({
      from: `小跑豬家具專線 <${config.from}>`,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    });
    return { success: true };
  } catch (err: any) {
    console.error("[Email/SMTP] Send failed:", err?.message);
    return { success: false, error: err?.message || "SMTP 發送失敗" };
  }
}

/** Send an email. Returns success/failure with optional error details. */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<{ success: boolean; error?: string; smtpNotConfigured?: boolean }> {
  if (isExternalEffectBlocked()) {
    const error = externalEffectBlockedMessage("Email 寄送");
    console.log(`[Email] ${error}`);
    return { success: false, error };
  }
  // ── 1. Try SendGrid if API key is available ──
  const sgApiKey = process.env.SENDGRID_API_KEY;
  const sgFromEmail = process.env.SENDGRID_FROM_EMAIL;
  console.log(`[Email] Attempting to send to: ${opts.to}, SendGrid configured: ${!!(sgApiKey && sgFromEmail)}, from: ${sgFromEmail || 'NOT SET'}`);
  if (sgApiKey && sgFromEmail) {
    try {
      sgMail.setApiKey(sgApiKey);
      await sgMail.send({
        to: opts.to,
        from: { email: sgFromEmail, name: "小跑豬家具專線" },
        subject: opts.subject,
        html: opts.html,
        text: opts.text || opts.subject,
      });
      console.log(`[Email/SendGrid] Successfully sent to: ${opts.to}`);
      return { success: true };
    } catch (err: any) {
      const statusCode = err?.code || err?.response?.statusCode;
      const errors = err?.response?.body?.errors;
      const msg = errors?.[0]?.message || err?.message || "SendGrid 發送失敗";
      console.error(`[Email/SendGrid] Send failed to ${opts.to}:`, {
        statusCode,
        message: msg,
        errors: JSON.stringify(errors),
        fullError: err?.response?.body ? JSON.stringify(err.response.body) : err?.message,
      });
      // SendGrid 額度、寄件網域或暫時服務錯誤不應阻斷已配置的 SMTP 備援。
      // 僅在 SMTP 也無法寄送時才把失敗交給呼叫端顯示。
      const smtpConfig = await getSmtpConfig();
      if (smtpConfig) {
        console.warn("[Email] SendGrid failed; attempting configured SMTP fallback", { statusCode });
        const smtpResult = await sendWithSmtp(opts, smtpConfig);
        if (smtpResult.success) return smtpResult;
        return { success: false, error: `SendGrid error (${statusCode}): ${msg}; SMTP fallback failed: ${smtpResult.error}` };
      }
      return { success: false, error: `SendGrid error (${statusCode}): ${msg}` };
    }
  }

  // ── 2. Fallback to SMTP ──
  const config = await getSmtpConfig();
  if (!config) {
    return { success: false, smtpNotConfigured: true, error: "Email 服務尚未設定（需要 SENDGRID_API_KEY 或 SMTP 設定）" };
  }

  return sendWithSmtp(opts, config);
}

/** Build HTML for email verification email */
export function buildVerifyEmailHtml(opts: {
  userName: string;
  verifyUrl: string;
  expiryHours: number;
}): string {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Email 驗證</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:'Noto Sans TC',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:#1e40af;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:0.5px;">🐷 小跑豬家具專線</h1>
              <p style="margin:8px 0 0;color:#bfdbfe;font-size:14px;">Email 驗證通知</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              <p style="margin:0 0 16px;color:#374151;font-size:16px;">親愛的 <strong>${opts.userName}</strong>，您好！</p>
              <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
                感謝您設定 Email。請點擊下方按鈕完成驗證，驗證後您的電子發票將寄送至此信箱。
              </p>
              <!-- CTA Button -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:8px 0 32px;">
                    <a href="${opts.verifyUrl}"
                       style="display:inline-block;background:#1e40af;color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:8px;font-size:16px;font-weight:600;letter-spacing:0.3px;">
                      ✉️ 驗證我的 Email
                    </a>
                  </td>
                </tr>
              </table>
              <!-- Info Box -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#eff6ff;border-radius:8px;border-left:4px solid #3b82f6;">
                <tr>
                  <td style="padding:16px 20px;">
                    <p style="margin:0 0 8px;color:#1e40af;font-size:14px;font-weight:600;">📋 重要說明</p>
                    <ul style="margin:0;padding-left:20px;color:#374151;font-size:13px;line-height:1.8;">
                      <li>此驗證連結有效期為 <strong>${opts.expiryHours} 小時</strong></li>
                      <li>驗證後，集運完成時電子發票將寄送至此信箱</li>
                      <li>若非您本人操作，請忽略此郵件</li>
                    </ul>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;color:#9ca3af;font-size:12px;">
                若按鈕無法點擊，請複製以下連結至瀏覽器：<br>
                <a href="${opts.verifyUrl}" style="color:#3b82f6;word-break:break-all;">${opts.verifyUrl}</a>
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
              <p style="margin:0;color:#9ca3af;font-size:12px;">此郵件由系統自動發送，請勿直接回覆。</p>
              <p style="margin:4px 0 0;color:#9ca3af;font-size:12px;">© 小跑豬家具專線</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Build HTML for forgot password email */
export function buildForgotPasswordHtml(opts: {
  userName: string;
  resetUrl: string;
  expiryHours: number;
}): string {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>重設密碼</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:'Noto Sans TC',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1e40af;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;">🐷 小跑豬家具專線</h1>
              <p style="margin:8px 0 0;color:#bfdbfe;font-size:14px;">密碼重設通知</p>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="margin:0 0 16px;color:#374151;font-size:16px;">親愛的 <strong>${opts.userName}</strong>，您好！</p>
              <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
                我們收到了您的密碼重設申請。請點擊下方按鈕設定新密碼，連結有效期為 <strong>${opts.expiryHours} 小時</strong>。
              </p>
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:8px 0 32px;">
                    <a href="${opts.resetUrl}"
                       style="display:inline-block;background:#1e40af;color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:8px;font-size:16px;font-weight:600;">
                      🔑 重設我的密碼
                    </a>
                  </td>
                </tr>
              </table>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#fef3c7;border-radius:8px;border-left:4px solid #f59e0b;">
                <tr>
                  <td style="padding:16px 20px;">
                    <p style="margin:0 0 8px;color:#92400e;font-size:14px;font-weight:600;">⚠️ 安全提醒</p>
                    <ul style="margin:0;padding-left:20px;color:#374151;font-size:13px;line-height:1.8;">
                      <li>此連結有效期為 <strong>${opts.expiryHours} 小時</strong>，過期後需重新申請</li>
                      <li>若非您本人操作，請忽略此郵件，您的帳號仍然安全</li>
                      <li>請勿將此連結分享給任何人</li>
                    </ul>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;color:#9ca3af;font-size:12px;">
                若按鈕無法點擊，請複製以下連結至瀏覽器：<br>
                <a href="${opts.resetUrl}" style="color:#3b82f6;word-break:break-all;">${opts.resetUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
              <p style="margin:0;color:#9ca3af;font-size:12px;">此郵件由系統自動發送，請勿直接回覆。</p>
              <p style="margin:4px 0 0;color:#9ca3af;font-size:12px;">© 小跑豬家具專線</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Build HTML for admin-reset password notification */
export function buildAdminResetPasswordHtml(opts: {
  userName: string;
  email: string;
  tempPassword: string;
}): string {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>密碼已重設</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:'Noto Sans TC',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1e40af;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;">🐷 小跑豬家具專線</h1>
              <p style="margin:8px 0 0;color:#bfdbfe;font-size:14px;">密碼重設通知</p>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="margin:0 0 16px;color:#374151;font-size:16px;">親愛的 <strong>${opts.userName}</strong>，您好！</p>
              <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
                您的帳號密碼已由管理員重設為臨時密碼，請使用以下資訊登入，並<strong>立即修改為您自己的密碼</strong>。
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#eff6ff;border-radius:8px;border:1px solid #bfdbfe;">
                <tr>
                  <td style="padding:20px 24px;">
                    <p style="margin:0 0 8px;color:#1e40af;font-size:14px;font-weight:600;">📋 登入資訊</p>
                    <p style="margin:0 0 4px;color:#374151;font-size:14px;">Email：<strong>${opts.email}</strong></p>
                    <p style="margin:0;color:#374151;font-size:14px;">臨時密碼：<strong style="font-family:monospace;font-size:18px;color:#dc2626;">${opts.tempPassword}</strong></p>
                  </td>
                </tr>
              </table>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;background:#fef2f2;border-radius:8px;border-left:4px solid #ef4444;">
                <tr>
                  <td style="padding:16px 20px;">
                    <p style="margin:0 0 8px;color:#991b1b;font-size:14px;font-weight:600;">🔒 重要提醒</p>
                    <ul style="margin:0;padding-left:20px;color:#374151;font-size:13px;line-height:1.8;">
                      <li>請登入後立即前往「個人設定 → 修改密碼」更改為您自己的密碼</li>
                      <li>臨時密碼請勿分享給任何人</li>
                      <li>若非您本人申請重設，請立即聯絡客服</li>
                    </ul>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
              <p style="margin:0;color:#9ca3af;font-size:12px;">此郵件由系統自動發送，請勿直接回覆。</p>
              <p style="margin:4px 0 0;color:#9ca3af;font-size:12px;">© 小跑豬家具專線</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
