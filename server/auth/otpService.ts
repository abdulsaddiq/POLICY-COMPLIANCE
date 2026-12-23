import crypto from 'node:crypto';

export type OtpPurpose = 'signup' | 'password_reset';
export type OtpChannel = 'email' | 'phone';

export const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const RESET_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function isValidOtpCode(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{6}$/.test(raw.trim());
}

export function hashOtpCode(code: string, purpose: OtpPurpose, destination: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto
    .createHash('sha256')
    .update(`${salt}:${purpose}:${destination.toLowerCase()}:${code.trim()}`)
    .digest('hex');
  return `${salt}:${digest}`;
}

export function verifyOtpHash(
  code: string,
  purpose: OtpPurpose,
  destination: string,
  storedHash: string
): boolean {
  if (!isValidOtpCode(code) || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const computed = crypto
      .createHash('sha256')
      .update(`${salt}:${purpose}:${destination.toLowerCase()}:${code.trim()}`)
      .digest();
    const expected = Buffer.from(expectedHex, 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

export function maskDestination(destination: string, channel: OtpChannel): string {
  if (channel === 'email') {
    const at = destination.indexOf('@');
    if (at <= 0) return '***';
    const local = destination.slice(0, at);
    const domain = destination.slice(at + 1);
    const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
    return `${visible}***@${domain}`;
  }
  const digits = destination.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  const tail = digits.slice(-4);
  const prefix = destination.trim().startsWith('+') ? '+' : '';
  return `${prefix}****${tail}`;
}

export function isEmailOtpConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.OTP_EMAIL_FROM);
}

export function isSmsOtpConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );
}

export function isOtpDeliveryConfigured(channel: OtpChannel): boolean {
  return channel === 'email' ? isEmailOtpConfigured() : isSmsOtpConfigured();
}

export interface OtpDeliveryResult {
  deliveryMode: 'sent' | 'preview';
  previewCode?: string;
}

/**
 * Delivers a 6-digit OTP via Resend (email) or Twilio (SMS) when configured in server env.
 * When external credentials are not configured yet, returns previewMode so the full
 * OTP verification workflow remains usable and testable without breaking sign-up or recovery.
 */
export async function deliverOtpCode(params: {
  channel: OtpChannel;
  destination: string;
  code: string;
  purpose: OtpPurpose;
}): Promise<OtpDeliveryResult> {
  const { channel, destination, code, purpose } = params;
  const label = purpose === 'signup' ? 'Verify your PolicyGuard account' : 'Reset your PolicyGuard password';
  const bodyText =
    purpose === 'signup'
      ? `Your PolicyGuard verification code is ${code}. It expires in 10 minutes. If you didn't request this, you can safely ignore it.`
      : `Your PolicyGuard password reset code is ${code}. It expires in 10 minutes. If you didn't request this, you can safely ignore it.`;

  if (channel === 'email' && isEmailOtpConfigured()) {
    const apiKey = process.env.RESEND_API_KEY!;
    const from = process.env.OTP_EMAIL_FROM!;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [destination],
        subject: `${code} — ${label}`,
        text: bodyText,
      }),
    });
    if (!response.ok) {
      throw new Error('Could not send the verification email. Please try again in a moment.');
    }
    return { deliveryMode: 'sent' };
  }

  if (channel === 'phone' && isSmsOtpConfigured()) {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const token = process.env.TWILIO_AUTH_TOKEN!;
    const from = process.env.TWILIO_FROM_NUMBER!;
    const form = new URLSearchParams({
      To: destination,
      From: from,
      Body: bodyText,
    });
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      }
    );
    if (!response.ok) {
      throw new Error('Could not send the verification SMS. Please check the number and try again.');
    }
    return { deliveryMode: 'sent' };
  }

  // No external email/SMS provider configured yet — return preview delivery metadata
  return { deliveryMode: 'preview', previewCode: code };
}
