import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ensureStorageDirs, loadSettings, resolveSafeChildPath, resolveSafeUploadPath, sanitizeFilename, validateStartupConfig } from './server/config/settings';
import { PolicyDatabase } from './server/database/db';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createRateLimiter,
  detectIdentifier,
  formatPhoneSuffix,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  normalizeEmail,
  normalizePhone,
  parseCookies,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DEFAULT_SECONDS,
  SESSION_TTL_REMEMBER_SECONDS,
  toPublicUser,
  validateFullName,
  validateOrganization,
  validatePassword,
  verifyPassword,
} from './server/auth/authService';
import {
  deliverOtpCode,
  generateOtpCode,
  hashOtpCode,
  isOtpDeliveryConfigured,
  isValidOtpCode,
  maskDestination,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  RESET_TOKEN_TTL_SECONDS,
  verifyOtpHash,
  type OtpChannel,
} from './server/auth/otpService';
import type { AuthUserRecord, UserScope } from './server/types';
import { GeminiEmbedder } from './server/ingestion/embedder';
import { PolicyIndexer } from './server/ingestion/indexer';
import { ensureSamplePolicyFiles } from './server/ingestion/samplePolicies';
import { PolicyRetriever } from './server/retrieval/retriever';
import { ComplianceEngine, sanitizeErrorMessage } from './server/assessment/engine';
import { PROMPT_VERSION } from './server/assessment/prompts';
import { EVALUATION_SUITE, EXAMPLE_PROPOSALS } from './server/evaluation/testCases';
import { EvaluationRunner } from './server/evaluation/runner';

interface AuthenticatedRequest extends Request {
  authUser?: AuthUserRecord;
  authSessionId?: string;
  authTokenHash?: string;
  authSource?: 'cookie' | 'bearer';
}

function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

async function bootstrap() {
  const settings = loadSettings();
  ensureStorageDirs(settings);
  const configWarnings = validateStartupConfig(settings);

  const db = new PolicyDatabase(settings.dbPath);
  const embedder = new GeminiEmbedder(settings, db);
  const indexer = new PolicyIndexer(settings, db, embedder);
  const retriever = new PolicyRetriever(settings, db, embedder);
  const engine = new ComplianceEngine(settings, db, retriever);
  const evalRunner = new EvaluationRunner(settings, db, engine);

  for (const w of configWarnings) {
    db.log('warn', 'config', w);
  }

  // Idempotently generate and index the 5 sample policies on startup
  let sampleSeedStatus = { total: 0, newlyIndexed: 0, skipped: 0, failed: 0, errors: [] as string[] };
  let isSeeding = false;

  async function seedSamplesIfNeeded(forceIfEmpty = false) {
    if (isSeeding) return sampleSeedStatus;
    isSeeding = true;
    try {
      const files = await ensureSamplePolicyFiles(settings.samplesDir);
      const existingDocs = db.listDocuments();
      if (!forceIfEmpty && existingDocs.length > 0) {
        // Only ingest any sample file that isn't already indexed by SHA/name
        let newlyIndexed = 0;
        let skipped = 0;
        let failed = 0;
        const errors: string[] = [];
        for (const f of files) {
          const outcome = await indexer.ingestFileIfChanged(f.path, 'sample', f.category);
          if (outcome.status === 'indexed' || outcome.status === 'partial') newlyIndexed++;
          else if (outcome.status === 'skipped_unchanged' || outcome.status === 'skipped_duplicate') skipped++;
          else {
            failed++;
            if (outcome.error) errors.push(outcome.error);
          }
        }
        sampleSeedStatus = { total: files.length, newlyIndexed, skipped, failed, errors };
        return sampleSeedStatus;
      }

      let newlyIndexed = 0;
      let skipped = 0;
      let failed = 0;
      const errors: string[] = [];
      for (const f of files) {
        const outcome = await indexer.ingestFileIfChanged(f.path, 'sample', f.category);
        if (outcome.status === 'indexed' || outcome.status === 'partial') newlyIndexed++;
        else if (outcome.status === 'skipped_unchanged' || outcome.status === 'skipped_duplicate') skipped++;
        else {
          failed++;
          if (outcome.error) errors.push(outcome.error);
        }
      }
      sampleSeedStatus = { total: files.length, newlyIndexed, skipped, failed, errors };
      return sampleSeedStatus;
    } finally {
      isSeeding = false;
    }
  }

  // Migrate any pre-auth assessments (user_id IS NULL) to the earliest admin once
  const migratedAssessments = db.migrateLegacyAssessmentsToFirstAdmin();
  if (migratedAssessments > 0) {
    db.log('info', 'startup', `Assigned ${migratedAssessments} legacy assessment(s) to primary workspace account.`);
  }

  // Kick off master template sample policy indexing asynchronously so the server binds port 3000 fast
  void seedSamplesIfNeeded(false)
    .then(() => {
      // Ensure any already-registered account gets its own 10 isolated sample policies immediately
      const existingUsers = db.listUsers();
      for (const u of existingUsers) {
        indexer.ensureUserDefaultSamples(u.id, false);
      }
    })
    .catch((err) => {
      db.log('error', 'startup', `Sample policy seeding failed: ${err instanceof Error ? err.message : String(err)}`);
    });

  // Prune expired sessions and OTP challenges on startup
  db.deleteExpiredSessions();
  db.deleteExpiredOtpChallenges();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const loginLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 15 });
  const signupLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 12 });
  const otpSendLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 10 });
  const otpVerifyLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 20 });
  const forgotLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 10 });

  function isSecureRequest(req: Request): boolean {
    if (req.secure) return true;
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return proto === 'https';
  }

  function clientKey(req: Request, extra = ''): string {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    return extra ? `${ip}:${extra}` : ip;
  }

  function passesCsrfCheck(req: Request): boolean {
    const requestedWith = String(req.headers['x-requested-with'] || '');
    if (requestedWith === 'PolicyGuard') return true;
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      return Boolean(expectedHost) && originHost === expectedHost;
    } catch {
      return false;
    }
  }

  function resolveAuth(req: AuthenticatedRequest): boolean {
    const authHeader = req.headers.authorization;
    let rawToken = '';
    let source: 'cookie' | 'bearer' = 'cookie';

    if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
      rawToken = authHeader.replace(/^Bearer\s+/i, '').trim();
      source = 'bearer';
    } else {
      const cookies = parseCookies(req.headers.cookie);
      rawToken = cookies[SESSION_COOKIE_NAME] || '';
      source = 'cookie';
    }

    if (!rawToken || rawToken.length < 16 || rawToken.length > 256) return false;
    const tokenHash = hashSessionToken(rawToken);
    const hit = db.getSessionWithUser(tokenHash);
    if (!hit) return false;

    req.authUser = hit.user;
    req.authSessionId = hit.sessionId;
    req.authTokenHash = tokenHash;
    req.authSource = source;
    return true;
  }

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!resolveAuth(req) || !req.authUser) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    if (
      req.authSource === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !passesCsrfCheck(req)
    ) {
      res.status(403).json({ error: 'Security check failed. Please refresh and try again.' });
      return;
    }
    next();
  }

  function userScope(req: AuthenticatedRequest): UserScope {
    return {
      userId: req.authUser!.id,
      isAdmin: req.authUser!.role === 'admin',
    };
  }

  function issueSession(req: Request, res: Response, user: AuthUserRecord, rememberMe: boolean): string {
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const maxAgeSec = rememberMe ? SESSION_TTL_REMEMBER_SECONDS : SESSION_TTL_DEFAULT_SECONDS;
    const expiresAt = new Date(Date.now() + maxAgeSec * 1000).toISOString();
    const sessionId = `sess_${crypto.randomBytes(12).toString('hex')}`;
    db.createSession({
      id: sessionId,
      tokenHash,
      userId: user.id,
      expiresAt,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    });
    res.setHeader('Set-Cookie', buildSessionCookie(token, maxAgeSec, isSecureRequest(req)));
    return token;
  }

  // Public health endpoint (no sensitive internals)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Auth routes
  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    const hasUsers = db.countUsers() > 0;
    if (resolveAuth(req) && req.authUser) {
      try {
        indexer.ensureUserDefaultSamples(req.authUser.id, false);
      } catch (err) {
        db.log('warn', 'auth', `Could not ensure default samples on session restore for ${req.authUser.id}`, {
          error: err instanceof Error ? err.message : String(err),
        });
      }
      res.json({ user: toPublicUser(req.authUser), hasUsers });
      return;
    }
    res.json({ user: null, hasUsers });
  });

  function checkResendCooldown(purpose: 'signup' | 'password_reset', destination: string): number {
    const latest = db.getLatestOtpChallenge(purpose, destination);
    if (!latest) return 0;
    const elapsedSec = Math.floor((Date.now() - Date.parse(latest.createdAt)) / 1000);
    if (Number.isNaN(elapsedSec) || elapsedSec >= OTP_RESEND_COOLDOWN_SECONDS) return 0;
    return Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - elapsedSec);
  }

  function resolveSignupChannel(
    requested: unknown,
    email: string | null,
    phone: string | null
  ): { channel: OtpChannel; destination: string } | null {
    if (requested === 'phone' && phone) return { channel: 'phone', destination: phone };
    if (requested === 'email' && email) return { channel: 'email', destination: email };
    if (email) return { channel: 'email', destination: email };
    if (phone) return { channel: 'phone', destination: phone };
    return null;
  }

  app.post('/api/auth/signup/request-otp', async (req: Request, res: Response) => {
    const ipLimit = otpSendLimiter.check(clientKey(req, 'signup-otp'));
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Too many verification code requests. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const nameCheck = validateFullName(req.body?.fullName);
    if (!nameCheck.valid) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : null;
    const phone = rawPhone ? normalizePhone(rawPhone) : null;

    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (rawPhone && !phone) {
      res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits).' });
      return;
    }
    if (!email && !phone) {
      res.status(400).json({ error: 'Enter at least an email address or a phone number to create your account.' });
      return;
    }

    const passwordCheck = validatePassword(req.body?.password);
    if (!passwordCheck.valid) {
      res.status(400).json({ error: passwordCheck.error });
      return;
    }

    if (email && db.getUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists. Try signing in instead.' });
      return;
    }

    const phoneSuffix = phone ? formatPhoneSuffix(phone) : null;
    if (phone && db.getUserByPhone(phone, phoneSuffix || undefined)) {
      res.status(409).json({ error: 'An account with this phone number already exists. Try signing in instead.' });
      return;
    }

    const target = resolveSignupChannel(req.body?.channel, email, phone);
    if (!target) {
      res.status(400).json({ error: 'Choose an email address or phone number to verify.' });
      return;
    }

    const cooldown = checkResendCooldown('signup', target.destination);
    if (cooldown > 0) {
      res.status(429).json({
        error: `Please wait ${cooldown} seconds before requesting another code.`,
        retryAfterSec: cooldown,
      });
      return;
    }

    const code = generateOtpCode();
    const challengeId = `otp_${crypto.randomBytes(12).toString('hex')}`;
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

    db.invalidateActiveOtpChallenges('signup', target.destination);
    db.createOtpChallenge({
      id: challengeId,
      purpose: 'signup',
      channel: target.channel,
      destination: target.destination,
      userId: null,
      codeHash: hashOtpCode(code, 'signup', target.destination),
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    });

    try {
      const delivery = await deliverOtpCode({
        channel: target.channel,
        destination: target.destination,
        code,
        purpose: 'signup',
      });
      db.log('info', 'auth', `Signup OTP issued via ${target.channel}`, {
        deliveryMode: delivery.deliveryMode,
      });
      res.json({
        ok: true,
        challengeId,
        channel: target.channel,
        maskedDestination: maskDestination(target.destination, target.channel),
        deliveryMode: delivery.deliveryMode,
        ...(delivery.deliveryMode === 'preview' && delivery.previewCode
          ? { previewCode: delivery.previewCode }
          : {}),
        expiresInSeconds: OTP_TTL_SECONDS,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
    } catch (err) {
      db.consumeOtpChallenge(challengeId);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not send the verification code. Please try again.',
      });
    }
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const ipLimit = signupLimiter.check(clientKey(req, 'signup'));
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Too many sign-up attempts. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const nameCheck = validateFullName(req.body?.fullName);
    if (!nameCheck.valid) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : null;
    const phone = rawPhone ? normalizePhone(rawPhone) : null;

    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (rawPhone && !phone) {
      res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits).' });
      return;
    }
    if (!email && !phone) {
      res.status(400).json({ error: 'Enter at least an email address or a phone number to create your account.' });
      return;
    }

    const passwordCheck = validatePassword(req.body?.password);
    if (!passwordCheck.valid) {
      res.status(400).json({ error: passwordCheck.error });
      return;
    }

    const otpChallengeId = typeof req.body?.otpChallengeId === 'string' ? req.body.otpChallengeId.trim() : '';
    const otpCode = typeof req.body?.otpCode === 'string' ? req.body.otpCode.trim() : '';
    if (!otpChallengeId || !isValidOtpCode(otpCode)) {
      res.status(400).json({ error: 'Enter the 6-digit verification code sent to your email or phone.' });
      return;
    }

    const challenge = db.getOtpChallengeById(otpChallengeId);
    if (!challenge || challenge.purpose !== 'signup' || challenge.consumedAt) {
      res.status(400).json({ error: 'This verification code is no longer valid. Request a new code.' });
      return;
    }

    const expiresMs = Date.parse(challenge.expiresAt);
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      db.consumeOtpChallenge(challenge.id);
      res.status(400).json({ error: 'This verification code has expired. Request a new code.' });
      return;
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      db.consumeOtpChallenge(challenge.id);
      res.status(429).json({ error: 'Too many incorrect attempts. Request a new verification code.' });
      return;
    }

    const expectedDestination = challenge.channel === 'email' ? email : phone;
    if (!expectedDestination || expectedDestination.toLowerCase() !== challenge.destination.toLowerCase()) {
      res.status(400).json({
        error: 'Your email or phone changed after the code was sent. Please request a new code.',
      });
      return;
    }

    if (
      req.body?.verificationChannel &&
      (req.body.verificationChannel === 'email' || req.body.verificationChannel === 'phone') &&
      req.body.verificationChannel !== challenge.channel
    ) {
      res.status(400).json({ error: 'Verification channel mismatch. Please request a new code.' });
      return;
    }

    if (!verifyOtpHash(otpCode, 'signup', challenge.destination, challenge.codeHash)) {
      const attempts = db.incrementOtpAttempts(challenge.id);
      const remaining = Math.max(0, challenge.maxAttempts - attempts);
      if (remaining === 0) {
        db.consumeOtpChallenge(challenge.id);
        res.status(429).json({ error: 'Too many incorrect attempts. Request a new verification code.' });
        return;
      }
      res.status(400).json({
        error: `That code doesn't match. You have ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
      });
      return;
    }

    if (email && db.getUserByEmail(email)) {
      db.consumeOtpChallenge(challenge.id);
      res.status(409).json({ error: 'An account with this email already exists. Try signing in instead.' });
      return;
    }

    const phoneSuffix = phone ? formatPhoneSuffix(phone) : null;
    if (phone && db.getUserByPhone(phone, phoneSuffix || undefined)) {
      db.consumeOtpChallenge(challenge.id);
      res.status(409).json({ error: 'An account with this phone number already exists. Try signing in instead.' });
      return;
    }

    if (!db.consumeOtpChallenge(challenge.id)) {
      res.status(400).json({ error: 'This verification code has already been used. Request a new code.' });
      return;
    }

    const isFirstUser = db.countUsers() === 0;
    const userId = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const user = db.createUser({
      id: userId,
      fullName: nameCheck.value,
      email,
      phone,
      phoneSuffix,
      role: isFirstUser ? 'admin' : 'member',
      organization: validateOrganization(req.body?.organization),
      passwordHash: hashPassword(req.body.password),
    });

    db.log('info', 'auth', `New account registered (${user.role})`, {
      userId: user.id,
      hasEmail: Boolean(user.email),
      hasPhone: Boolean(user.phone),
      verifiedVia: challenge.channel,
    });

    // Provision this new user's independent 10 pre-loaded sample policies immediately
    try {
      indexer.ensureUserDefaultSamples(user.id, false);
    } catch (err) {
      db.log('warn', 'startup', `Could not clone default samples for new user ${user.id}`, {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    const rememberMe = req.body?.rememberMe !== false;
    const token = issueSession(req, res, user, rememberMe);
    res.status(201).json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/forgot-password/request', async (req: Request, res: Response) => {
    const ipLimit = forgotLimiter.check(clientKey(req, 'forgot-otp'));
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Too many reset requests. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const parsed = detectIdentifier(req.body?.identifier);
    if (parsed.type === 'invalid' || !parsed.value) {
      res.status(400).json({ error: 'Enter a valid email address or phone number.' });
      return;
    }

    const channel: OtpChannel = parsed.type === 'email' ? 'email' : 'phone';
    const user =
      channel === 'email'
        ? db.getUserByEmail(parsed.value)
        : db.getUserByPhone(parsed.value, formatPhoneSuffix(parsed.value));

    const providerConfigured = isOtpDeliveryConfigured(channel);

    if (!user) {
      if (providerConfigured) {
        // Avoid account enumeration when real email/SMS delivery is enabled
        res.json({
          ok: true,
          channel,
          maskedDestination: maskDestination(parsed.value, channel),
          deliveryMode: 'sent',
          expiresInSeconds: OTP_TTL_SECONDS,
          resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
          message: `If an account exists for ${maskDestination(parsed.value, channel)}, we've sent a 6-digit reset code.`,
        });
        return;
      }
      res.status(404).json({
        error: 'No account found with that email address or phone number.',
      });
      return;
    }

    const destination = channel === 'email' ? user.email || parsed.value : user.phone || parsed.value;
    const cooldown = checkResendCooldown('password_reset', destination);
    if (cooldown > 0) {
      res.status(429).json({
        error: `Please wait ${cooldown} seconds before requesting another code.`,
        retryAfterSec: cooldown,
      });
      return;
    }

    const code = generateOtpCode();
    const challengeId = `otp_${crypto.randomBytes(12).toString('hex')}`;
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

    db.invalidateActiveOtpChallenges('password_reset', destination);
    db.createOtpChallenge({
      id: challengeId,
      purpose: 'password_reset',
      channel,
      destination,
      userId: user.id,
      codeHash: hashOtpCode(code, 'password_reset', destination),
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    });

    try {
      const delivery = await deliverOtpCode({
        channel,
        destination,
        code,
        purpose: 'password_reset',
      });
      db.log('info', 'auth', `Password reset OTP issued via ${channel}`, {
        userId: user.id,
        deliveryMode: delivery.deliveryMode,
      });
      res.json({
        ok: true,
        challengeId,
        channel,
        maskedDestination: maskDestination(destination, channel),
        deliveryMode: delivery.deliveryMode,
        ...(delivery.deliveryMode === 'preview' && delivery.previewCode
          ? { previewCode: delivery.previewCode }
          : {}),
        expiresInSeconds: OTP_TTL_SECONDS,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
    } catch (err) {
      db.consumeOtpChallenge(challengeId);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not send the reset code. Please try again.',
      });
    }
  });

  app.post('/api/auth/forgot-password/verify', (req: Request, res: Response) => {
    const ipLimit = otpVerifyLimiter.check(clientKey(req, 'forgot-verify'));
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Too many verification attempts. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!challengeId || !isValidOtpCode(code)) {
      res.status(400).json({ error: 'Enter the 6-digit code we sent you.' });
      return;
    }

    const challenge = db.getOtpChallengeById(challengeId);
    if (!challenge || challenge.purpose !== 'password_reset' || challenge.consumedAt || !challenge.userId) {
      res.status(400).json({ error: 'This reset code is no longer valid. Request a new code.' });
      return;
    }

    const expiresMs = Date.parse(challenge.expiresAt);
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      db.consumeOtpChallenge(challenge.id);
      res.status(400).json({ error: 'This reset code has expired. Request a new code.' });
      return;
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      db.consumeOtpChallenge(challenge.id);
      res.status(429).json({ error: 'Too many incorrect attempts. Request a new reset code.' });
      return;
    }

    if (!verifyOtpHash(code, 'password_reset', challenge.destination, challenge.codeHash)) {
      const attempts = db.incrementOtpAttempts(challenge.id);
      const remaining = Math.max(0, challenge.maxAttempts - attempts);
      if (remaining === 0) {
        db.consumeOtpChallenge(challenge.id);
        res.status(429).json({ error: 'Too many incorrect attempts. Request a new reset code.' });
        return;
      }
      res.status(400).json({
        error: `That code doesn't match. You have ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
      });
      return;
    }

    const resetToken = generateSessionToken();
    const resetExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_SECONDS * 1000).toISOString();
    db.markOtpVerifiedWithResetToken(challenge.id, hashSessionToken(resetToken), resetExpiresAt);
    res.json({
      ok: true,
      resetToken,
      expiresInSeconds: RESET_TOKEN_TTL_SECONDS,
    });
  });

  app.post('/api/auth/forgot-password/reset', (req: Request, res: Response) => {
    const ipLimit = otpVerifyLimiter.check(clientKey(req, 'forgot-reset'));
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Too many requests. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const resetToken = typeof req.body?.resetToken === 'string' ? req.body.resetToken.trim() : '';
    if (!resetToken || resetToken.length < 16 || resetToken.length > 256) {
      res.status(400).json({ error: 'Your reset session is invalid. Please start over.' });
      return;
    }

    const passwordCheck = validatePassword(req.body?.newPassword);
    if (!passwordCheck.valid) {
      res.status(400).json({ error: passwordCheck.error });
      return;
    }

    const challenge = db.getOtpChallengeByResetTokenHash(hashSessionToken(resetToken));
    if (
      !challenge ||
      challenge.purpose !== 'password_reset' ||
      !challenge.verifiedAt ||
      challenge.consumedAt ||
      !challenge.userId ||
      !challenge.resetExpiresAt
    ) {
      res.status(400).json({ error: 'Your reset session has expired or already been used. Please request a new code.' });
      return;
    }

    const resetExpiresMs = Date.parse(challenge.resetExpiresAt);
    if (Number.isNaN(resetExpiresMs) || resetExpiresMs <= Date.now()) {
      db.consumeOtpChallenge(challenge.id);
      res.status(400).json({ error: 'Your reset session has expired. Please request a new code.' });
      return;
    }

    if (!db.consumeOtpChallenge(challenge.id)) {
      res.status(400).json({ error: 'This reset link has already been used. Please request a new code.' });
      return;
    }

    db.updateUserPassword(challenge.userId, hashPassword(req.body.newPassword));
    db.deleteAllUserSessions(challenge.userId);
    db.log('info', 'auth', 'Password reset completed via OTP', {
      userId: challenge.userId,
      channel: challenge.channel,
    });

    res.json({
      ok: true,
      message: 'Your password has been updated. Sign in with your new password.',
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const rawIdentifier = req.body?.identifier;
    const parsed = detectIdentifier(rawIdentifier);
    const key = clientKey(req, `login:${parsed.value || 'invalid'}`);
    const limit = loginLimiter.check(key);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many sign-in attempts. Please wait ${limit.retryAfterSec} seconds and try again.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (parsed.type === 'invalid' || !parsed.value || !password) {
      res.status(400).json({ error: 'Enter your email or phone number and password.' });
      return;
    }

    if (db.countUsers() === 0) {
      res.status(401).json({
        error: 'No accounts exist in this workspace yet. Create an account first to sign in.',
        code: 'NO_USERS',
      });
      return;
    }

    const user =
      parsed.type === 'email'
        ? db.getUserByEmail(parsed.value)
        : db.getUserByPhone(parsed.value, formatPhoneSuffix(parsed.value));

    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email, phone number, or password.' });
      return;
    }

    loginLimiter.reset(key);
    db.updateUserLastLogin(user.id);
    try {
      indexer.ensureUserDefaultSamples(user.id, false);
    } catch (err) {
      db.log('warn', 'auth', `Could not ensure default samples on sign in for ${user.id}`, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    const refreshed = db.getUserById(user.id) ?? user;
    const rememberMe = req.body?.rememberMe !== false;
    const token = issueSession(req, res, refreshed, rememberMe);
    db.log('info', 'auth', `User signed in via ${parsed.type}`, { userId: refreshed.id });
    res.json({ user: toPublicUser(refreshed), token });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    if (resolveAuth(req) && req.authTokenHash) {
      db.deleteSessionByTokenHash(req.authTokenHash);
    }
    res.setHeader('Set-Cookie', buildClearSessionCookie(isSecureRequest(req)));
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const nameCheck = validateFullName(req.body?.fullName ?? user.fullName);
    if (!nameCheck.valid) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : null;
    const phone = rawPhone ? normalizePhone(rawPhone) : null;

    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (rawPhone && !phone) {
      res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits).' });
      return;
    }
    if (!email && !phone) {
      res.status(400).json({ error: 'Keep at least an email address or phone number on your account.' });
      return;
    }

    if (email) {
      const existing = db.getUserByEmail(email);
      if (existing && existing.id !== user.id) {
        res.status(409).json({ error: 'That email address is already linked to another account.' });
        return;
      }
    }

    const phoneSuffix = phone ? formatPhoneSuffix(phone) : null;
    if (phone) {
      const existing = db.getUserByPhone(phone, phoneSuffix || undefined);
      if (existing && existing.id !== user.id) {
        res.status(409).json({ error: 'That phone number is already linked to another account.' });
        return;
      }
    }

    const updated = db.updateUserProfile(user.id, {
      fullName: nameCheck.value,
      email,
      phone,
      phoneSuffix,
      organization: validateOrganization(req.body?.organization),
    });

    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    res.json({ user: toPublicUser(updated) });
  });

  app.post('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = req.body?.newPassword;

    if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Your current password is incorrect.' });
      return;
    }

    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.valid) {
      res.status(400).json({ error: passwordCheck.error });
      return;
    }

    db.updateUserPassword(user.id, hashPassword(newPassword));
    if (req.authSessionId) {
      db.deleteOtherUserSessions(user.id, req.authSessionId);
    }
    db.log('info', 'auth', 'User changed password', { userId: user.id });
    res.json({ ok: true });
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: settings.maxUploadBytes, files: 12 },
  });

  // Overview & config metadata (NO secrets ever returned)
  app.get('/api/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const scope = userScope(req);
    indexer.ensureUserDefaultSamples(scope.userId, false);
    const docs = db.listDocuments(scope);
    const assessments = db.listAssessments(undefined, scope);
    const latestEval = db.getLatestEvaluationRun();
    const consistency = db.checkConsistency(scope);
    res.json({
      policyCount: docs.length,
      samplePolicyCount: docs.filter((d) => d.origin === 'sample').length,
      uploadedPolicyCount: docs.filter((d) => d.origin === 'uploaded').length,
      chunkCount: consistency.chunkCount,
      assessmentCount: assessments.length,
      outdatedCount: assessments.filter((a) => a.outdated).length,
      consistency,
      isSeeding,
      sampleSeedStatus,
      config: {
        aiProvider: settings.aiProvider,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY || settings.geminiApiKey),
        geminiModel: settings.geminiModel,
        geminiEmbeddingModel: settings.geminiEmbeddingModel,
        thinkingLevel: settings.geminiThinkingLevel,
        promptVersion: PROMPT_VERSION,
        ragTopK: settings.ragTopK,
        ragFinalK: settings.ragFinalK,
        ragMinRelevanceScore: settings.ragMinRelevanceScore,
        chunkMaxChars: settings.chunkMaxChars,
        chunkOverlapChars: settings.chunkOverlapChars,
        maxUploadBytes: settings.maxUploadBytes,
      },
      configWarnings,
      examples: EXAMPLE_PROPOSALS,
      latestEvaluation: latestEval
        ? {
            id: latestEval.id,
            createdAt: latestEval.createdAt,
            status: latestEval.status,
            suiteSize: latestEval.suiteSize,
            metrics: latestEval.metrics,
          }
        : null,
    });
  });

  function canAccessDocument(doc: { origin: string; userId?: string | null }, scope: UserScope): boolean {
    return Boolean(doc.userId && doc.userId === scope.userId);
  }

  // Policies
  app.get('/api/policies', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const scope = userScope(req);
    indexer.ensureUserDefaultSamples(scope.userId, false);
    res.json({
      documents: db.listDocuments(scope),
      consistency: db.checkConsistency(scope),
      isSeeding,
    });
  });

  // Stream actual policy PDF safely (inline by default, attachment if ?download=1)
  app.get('/api/policies/:id/file', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const doc = db.getDocumentById(id);
    if (!doc || !canAccessDocument(doc, userScope(req))) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    let safePath: string;
    try {
      safePath =
        doc.origin === 'sample'
          ? resolveSafeChildPath(settings.samplesDir, path.basename(doc.filePath))
          : resolveSafeUploadPath(settings.uploadsDir, doc.filePath);
    } catch {
      res.status(400).json({ error: 'Invalid policy file path.' });
      return;
    }

    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Policy PDF file is missing on disk.' });
      return;
    }

    const download = req.query.download === '1' || req.query.download === 'true';
    const downloadName = sanitizeFilename(doc.filename);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${downloadName}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(safePath);
  });

  // Read-only structured text preview grouped by page for universal mobile/iframe reading
  app.get('/api/policies/:id/text', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const doc = db.getDocumentById(id);
    if (!doc || !canAccessDocument(doc, userScope(req))) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    const chunks = db.getChunksByDocumentId(doc.id);
    const pagesMap = new Map<
      number,
      Array<{ chunkId: string; sectionClause: string; heading: string; text: string }>
    >();
    for (const c of chunks) {
      const bucket = pagesMap.get(c.pageNumber) ?? [];
      bucket.push({
        chunkId: c.id,
        sectionClause: c.sectionClause,
        heading: c.heading,
        text: c.text,
      });
      pagesMap.set(c.pageNumber, bucket);
    }

    const pages = Array.from(pagesMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([pageNumber, sections]) => ({ pageNumber, sections }));

    res.json({
      document: doc,
      pages,
    });
  });

  app.post('/api/policies/upload', requireAuth, upload.array('files', 12), async (req: AuthenticatedRequest, res: Response) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Select at least one PDF file to upload.' });
      return;
    }

    const scope = userScope(req);
    const outcomes = [];
    for (const file of files) {
      const outcome = await indexer.ingestBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        origin: 'uploaded',
        userId: scope.userId,
      });
      outcomes.push(outcome);
    }

    const hasSuccess = outcomes.some((o) => o.status === 'indexed' || o.status === 'partial');
    res.status(hasSuccess ? 200 : outcomes.every((o) => o.status === 'skipped_duplicate') ? 200 : 400).json({
      outcomes,
      documents: db.listDocuments(scope),
      consistency: db.checkConsistency(scope),
    });
  });

  app.post('/api/policies/seed-samples', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const scope = userScope(req);
      const status = await seedSamplesIfNeeded(false);
      const cloneResult = indexer.ensureUserDefaultSamples(scope.userId, true);
      res.json({
        status: { ...status, clonedForUser: cloneResult.clonedCount },
        documents: db.listDocuments(scope),
        consistency: db.checkConsistency(scope),
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorMessage(err instanceof Error ? err.message : String(err)) });
    }
  });

  app.post('/api/policies/:id/reindex', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const scope = userScope(req);
    const doc = db.getDocumentById(id);
    if (!doc || !canAccessDocument(doc, scope)) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }
    const outcome = await indexer.reindexDocument(id);
    if (outcome.status === 'failed') {
      res.status(400).json({ error: outcome.message, outcome });
      return;
    }
    res.json({
      outcome,
      documents: db.listDocuments(scope),
      consistency: db.checkConsistency(scope),
    });
  });

  app.delete('/api/policies/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const scope = userScope(req);
    const doc = db.getDocumentById(id);
    if (!doc || !canAccessDocument(doc, scope)) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }
    const result = indexer.deleteDocument(id);
    if (!result.deleted) {
      res.status(404).json({ error: result.error || 'Policy not found.' });
      return;
    }
    res.json({
      deleted: true,
      filename: result.filename,
      outdatedCount: result.outdatedCount,
      documents: db.listDocuments(scope),
      consistency: db.checkConsistency(scope),
    });
  });

  // Compliance check (persists snapshot in SQLite)
  app.post('/api/assess', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const proposal = req.body?.proposal;
      const trace = await engine.assessProposal(proposal, { persist: true, userId: req.authUser!.id });
      res.json(trace);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.status(status).json({ error: message });
    }
  });

  // RAG pipeline interactive walkthrough (optionally non-persistent)
  app.post('/api/pipeline/inspect', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const proposal = req.body?.proposal;
      const persist = Boolean(req.body?.persist);
      const trace = await engine.assessProposal(proposal, { persist, userId: req.authUser!.id });
      res.json(trace);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.status(status).json({ error: message });
    }
  });

  // History
  app.get('/api/history/export.csv', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db.listAssessments(
      {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        verdict: typeof req.query.verdict === 'string' ? req.query.verdict : undefined,
        outdated: typeof req.query.outdated === 'string' ? req.query.outdated : undefined,
      },
      userScope(req)
    );

    const headers = [
      'id',
      'created_at',
      'verdict',
      'outdated',
      'outdated_reason',
      'proposal',
      'reasoning',
      'recommended_next_step',
      'required_approver',
      'missing_information',
      'citations',
      'model',
      'prompt_version',
      'latency_ms',
    ];

    const csvLines = [
      headers.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.createdAt,
          r.verdict,
          r.outdated ? 'yes' : 'no',
          r.outdatedReason ?? '',
          r.proposal,
          r.reasoning,
          r.recommendedNextStep,
          r.requiredApprover ?? '',
          r.missingInformation.join('; '),
          r.citations.map((c) => `${c.document} p.${c.page} ${c.clause}`).join('; '),
          r.model,
          r.promptVersion,
          r.latencyMs,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="policyguard_assessment_history.csv"');
    res.send(csvLines.join('\n'));
  });

  app.get('/api/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const assessments = db.listAssessments(
      {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        verdict: typeof req.query.verdict === 'string' ? req.query.verdict : undefined,
        outdated: typeof req.query.outdated === 'string' ? req.query.outdated : undefined,
      },
      userScope(req)
    );
    res.json({ assessments });
  });

  app.get('/api/history/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const record = db.getAssessmentById(String(req.params.id || ''), userScope(req));
    if (!record) {
      res.status(404).json({ error: 'Assessment record not found.' });
      return;
    }
    res.json(record);
  });

  // Evaluation
  app.get('/api/evaluation/suite', requireAuth, (_req: Request, res: Response) => {
    const counts = {
      Compliant: EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Compliant').length,
      'Non-Compliant': EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Non-Compliant').length,
      'Requires Approval': EVALUATION_SUITE.filter((c) => c.expectedVerdict === 'Requires Approval').length,
    };
    res.json({
      cases: EVALUATION_SUITE,
      counts,
      latestRun: db.getLatestEvaluationRun(),
      runs: db.listEvaluationRuns(8).map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        model: r.model,
        promptVersion: r.promptVersion,
        status: r.status,
        suiteSize: r.suiteSize,
        metrics: r.metrics,
      })),
    });
  });

  app.post('/api/evaluation/run', requireAuth, async (req: Request, res: Response) => {
    const docs = db.listDocuments();
    if (docs.length === 0 || db.countChunks() === 0) {
      res.status(409).json({ error: 'No indexed policies found. Seed or upload policy PDFs before running evaluation.' });
      return;
    }

    const rawLimit = Number(req.body?.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 && rawLimit < EVALUATION_SUITE.length ? Math.floor(rawLimit) : undefined;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders?.();

    const total = limit ?? EVALUATION_SUITE.length;
    res.write(JSON.stringify({ type: 'start', total }) + '\n');

    try {
      const run = await evalRunner.runSuite({
        limit,
        onProgress: (done, count, last) => {
          res.write(JSON.stringify({ type: 'progress', done, total: count, result: last }) + '\n');
        },
      });
      res.write(JSON.stringify({ type: 'done', run }) + '\n');
    } catch (err) {
      const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
      res.write(JSON.stringify({ type: 'error', error: msg }) + '\n');
    } finally {
      res.end();
    }
  });

  // Logs (admin-only)
  app.get('/api/logs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({ logs: db.getRecentLogs(60) });
  });

  // Multer & Express error handler
  app.use((err: Error & { code?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the maximum allowed size of 15 MB.' });
      return;
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      res.status(400).json({ error: 'Please upload up to 12 PDF files at a time.' });
      return;
    }
    const message = sanitizeErrorMessage(err.message || 'Internal server error');
    res.status(400).json({ error: message });
  });

  // Frontend Vite / static hosting
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(settings.port, '0.0.0.0', () => {
    console.log(`PolicyGuard server listening on http://localhost:${settings.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
