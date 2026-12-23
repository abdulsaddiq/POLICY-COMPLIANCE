import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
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
  toPublicUser,
  validatePassword,
  verifyPassword,
} from './authService';
import {
  generateOtpCode,
  hashOtpCode,
  isValidOtpCode,
  maskDestination,
  OTP_MAX_ATTEMPTS,
  verifyOtpHash,
} from './otpService';
import { PolicyDatabase } from '../database/db';

test('normalizes emails and phone numbers accurately', () => {
  assert.equal(normalizeEmail('  Alice@Company.COM '), 'alice@company.com');
  assert.equal(normalizeEmail('not-an-email'), null);

  assert.equal(normalizePhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizePhone('(415) 555-0192'), '4155550192');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(formatPhoneSuffix('+91 98765 43210'), '9876543210');

  assert.deepEqual(detectIdentifier('Maya@Campus.edu'), { type: 'email', value: 'maya@campus.edu' });
  assert.deepEqual(detectIdentifier('+91 98765 43210'), { type: 'phone', value: '+919876543210' });
  assert.equal(detectIdentifier('abc').type, 'invalid');
});

test('hashes and verifies passwords with random salt', () => {
  const hash1 = hashPassword('StrongPass!2026');
  const hash2 = hashPassword('StrongPass!2026');
  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword('StrongPass!2026', hash1), true);
  assert.equal(verifyPassword('WrongPass!2026', hash1), false);
  assert.equal(verifyPassword('StrongPass!2026', 'invalid-hash'), false);
  assert.equal(validatePassword('short').valid, false);
  assert.equal(validatePassword('ValidPass123').valid, true);
});

test('hashes session tokens, parses cookies, and enforces rate limits', () => {
  const token = generateSessionToken();
  assert.ok(token.length >= 32);
  assert.notEqual(hashSessionToken(token), token);

  const secureCookie = buildSessionCookie(token, 3600, true);
  assert.match(secureCookie, /HttpOnly/);
  assert.match(secureCookie, /Secure/);
  assert.match(secureCookie, /SameSite=None/);
  assert.match(secureCookie, /Partitioned/);

  const parsed = parseCookies(`other=1; pg_session=${encodeURIComponent(token)}; foo=bar`);
  assert.equal(parsed.pg_session, token);

  const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 2 });
  assert.equal(limiter.check('ip:user').allowed, true);
  assert.equal(limiter.check('ip:user').allowed, true);
  assert.equal(limiter.check('ip:user').allowed, false);
  limiter.reset('ip:user');
  assert.equal(limiter.check('ip:user').allowed, true);
});

test('SQLite persists users, sessions, phone suffix lookup, and multi-user isolation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-auth-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = new PolicyDatabase(dbPath);

  try {
    const u1 = db.createUser({
      id: 'usr_1',
      fullName: 'Aarav Patel',
      email: 'aarav@example.com',
      phone: '+919876543210',
      phoneSuffix: '9876543210',
      role: 'admin',
      organization: 'Engineering',
      passwordHash: hashPassword('SecretPass1!'),
    });
    const u2 = db.createUser({
      id: 'usr_2',
      fullName: 'Nadia Khan',
      email: 'nadia@example.com',
      phone: null,
      phoneSuffix: null,
      role: 'member',
      organization: 'Design',
      passwordHash: hashPassword('AnotherPass1!'),
    });

    assert.equal(db.countUsers(), 2);
    assert.equal(db.getUserByEmail('AARAV@example.com')?.id, u1.id);
    assert.equal(db.getUserByPhone('9876543210', '9876543210')?.id, u1.id);
    assert.equal('passwordHash' in toPublicUser(u1), false);

    // Session lifecycle
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    db.createSession({
      id: 'sess_1',
      tokenHash,
      userId: u1.id,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userAgent: 'unit-test',
    });
    assert.equal(db.getSessionWithUser(tokenHash)?.user.id, u1.id);
    db.deleteSessionByTokenHash(tokenHash);
    assert.equal(db.getSessionWithUser(tokenHash), null);

    // Multi-user assessment isolation + legacy null preserved for admin
    const base = {
      createdAt: new Date().toISOString(),
      proposal: 'Check hotel limit',
      verdict: 'Compliant' as const,
      reasoning: 'Within cap',
      recommendedNextStep: 'Proceed',
      requiredApprover: null,
      missingInformation: [],
      citations: [],
      evidenceSnapshot: [],
      referencedDocumentIds: [],
      outdated: false,
      outdatedReason: null,
      model: 'test',
      embeddingModel: 'test',
      promptVersion: 'v1',
      latencyMs: 10,
      retrievalLatencyMs: 5,
      llmLatencyMs: 5,
      retryCount: 0,
      errorMessage: null,
      subQueries: [],
      isFormalApprovalGap: false,
    };

    db.saveAssessment({ ...base, id: 'a_legacy', userId: null });
    db.saveAssessment({ ...base, id: 'a_u1', userId: u1.id });
    db.saveAssessment({ ...base, id: 'a_u2', userId: u2.id });

    // One-time migration attaches legacy unowned rows to earliest admin
    assert.equal(db.migrateLegacyAssessmentsToFirstAdmin(), 1);

    const adminList = db.listAssessments(undefined, { userId: u1.id, isAdmin: true }).map((a) => a.id);
    assert.deepEqual(new Set(adminList), new Set(['a_legacy', 'a_u1']));

    const memberList = db.listAssessments(undefined, { userId: u2.id, isAdmin: false }).map((a) => a.id);
    assert.deepEqual(memberList, ['a_u2']);
    assert.equal(db.getAssessmentById('a_u1', { userId: u2.id, isAdmin: false }), null);
    assert.equal(db.getAssessmentById('a_u2', { userId: u1.id, isAdmin: true }), null);

    // Master template sample policy + chunk cloning into independent user workspaces
    const now = new Date().toISOString();
    const tplDoc = {
      id: 'tpl_1',
      filename: 'sample_travel_policy.pdf',
      originalName: 'sample_travel_policy.pdf',
      title: 'SAMPLE Travel Policy',
      origin: 'sample' as const,
      sha256: 'sha_sample_travel_001',
      sizeBytes: 2048,
      pageCount: 1,
      extractedPageCount: 1,
      emptyPages: [],
      chunkCount: 1,
      status: 'indexed' as const,
      warnings: [],
      filePath: path.join(tmpDir, 'sample_travel_policy.pdf'),
      effectiveDate: '2026-01-01',
      category: 'Travel',
      createdAt: now,
      updatedAt: now,
      userId: null,
    };
    db.upsertDocument(tplDoc);
    db.replaceDocumentChunks(tplDoc.id, [
      {
        id: 'tpl_1_p1_c0',
        documentId: tplDoc.id,
        documentName: tplDoc.filename,
        documentTitle: tplDoc.title,
        origin: 'sample',
        pageNumber: 1,
        sectionClause: 'Section 1.1',
        heading: 'Lodging',
        text: 'Hotel cap is $220 per night.',
        contentHash: 'hash_001',
        charCount: 28,
        tokenEstimate: 7,
        embeddingModel: 'gemini-embedding-2',
        embedding: [0.1, 0.2, 0.3],
        createdAt: now,
      },
    ]);

    const c1 = db.cloneSampleDocumentsForUser(u1.id, ['sample_travel_policy.pdf']);
    const c2 = db.cloneSampleDocumentsForUser(u2.id, ['sample_travel_policy.pdf']);
    assert.equal(c1.clonedCount, 1);
    assert.equal(c2.clonedCount, 1);

    const u1Docs = db.listDocuments({ userId: u1.id, isAdmin: true });
    const u2Docs = db.listDocuments({ userId: u2.id, isAdmin: false });
    assert.equal(u1Docs.length, 1);
    assert.equal(u2Docs.length, 1);
    assert.notEqual(u1Docs[0].id, u2Docs[0].id);

    // Identical SHA-256 uploads stay strictly per-user
    db.upsertDocument({
      ...tplDoc,
      id: 'u1_private',
      origin: 'uploaded',
      filename: 'private.pdf',
      sha256: 'sha_same_upload',
      userId: u1.id,
    });
    assert.equal(db.getDocumentBySha256('sha_same_upload', u1.id)?.id, 'u1_private');
    assert.equal(db.getDocumentBySha256('sha_same_upload', u2.id), null);

    // Deleting u1's sample copy leaves u2's copy and chunks completely intact
    db.deleteDocument(u1Docs[0].id);
    assert.equal(db.listDocuments({ userId: u1.id, isAdmin: true }).length, 1); // only private.pdf
    assert.equal(db.listDocuments({ userId: u2.id, isAdmin: false }).length, 1); // sample still intact
    assert.equal(db.getAllChunks(true, { userId: u2.id, isAdmin: false }).length, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('OTP generation, salted hashing, verification, and destination masking', () => {
  const code = generateOtpCode();
  assert.equal(isValidOtpCode(code), true);
  assert.equal(isValidOtpCode('12345'), false);
  assert.equal(isValidOtpCode('abcdef'), false);

  const hash1 = hashOtpCode(code, 'signup', 'maya@example.com');
  const hash2 = hashOtpCode(code, 'signup', 'maya@example.com');
  assert.notEqual(hash1, hash2);

  assert.equal(verifyOtpHash(code, 'signup', 'MAYA@example.com', hash1), true);
  assert.equal(verifyOtpHash(code, 'password_reset', 'maya@example.com', hash1), false);
  assert.equal(verifyOtpHash(code, 'signup', 'other@example.com', hash1), false);
  assert.equal(verifyOtpHash('000000', 'signup', 'maya@example.com', hash1), false);

  assert.equal(maskDestination('maya.sharma@company.com', 'email'), 'ma***@company.com');
  assert.equal(maskDestination('+919876543210', 'phone'), '+****3210');
});

test('SQLite OTP lifecycle: attempt lockout, single-use consumption, reset token, and session revocation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-otp-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = new PolicyDatabase(dbPath);

  try {
    const user = db.createUser({
      id: 'usr_otp',
      fullName: 'Riya Verma',
      email: 'riya@example.com',
      phone: '+919811122233',
      phoneSuffix: '9811122233',
      role: 'member',
      organization: 'Ops',
      passwordHash: hashPassword('OldPassword1!'),
    });

    // Create two active sessions to verify revocation on reset
    const tok1 = hashSessionToken(generateSessionToken());
    const tok2 = hashSessionToken(generateSessionToken());
    const sessionExp = new Date(Date.now() + 60_000).toISOString();
    db.createSession({ id: 's1', tokenHash: tok1, userId: user.id, expiresAt: sessionExp, userAgent: 'a' });
    db.createSession({ id: 's2', tokenHash: tok2, userId: user.id, expiresAt: sessionExp, userAgent: 'b' });
    assert.ok(db.getSessionWithUser(tok1));
    assert.ok(db.getSessionWithUser(tok2));

    // Attempt counter & invalidation
    const code = '482910';
    db.createOtpChallenge({
      id: 'otp_signup_1',
      purpose: 'signup',
      channel: 'email',
      destination: 'new@example.com',
      userId: null,
      codeHash: hashOtpCode(code, 'signup', 'new@example.com'),
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    assert.equal(db.incrementOtpAttempts('otp_signup_1'), 1);
    assert.equal(db.incrementOtpAttempts('otp_signup_1'), 2);
    assert.equal(db.consumeOtpChallenge('otp_signup_1'), true);
    assert.equal(db.consumeOtpChallenge('otp_signup_1'), false); // single-use

    // Password reset challenge -> verify -> reset token -> consume -> revoke sessions
    const resetCode = '739104';
    db.createOtpChallenge({
      id: 'otp_reset_1',
      purpose: 'password_reset',
      channel: 'phone',
      destination: '+919811122233',
      userId: user.id,
      codeHash: hashOtpCode(resetCode, 'password_reset', '+919811122233'),
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    assert.equal(db.getLatestOtpChallenge('password_reset', '+919811122233')?.id, 'otp_reset_1');

    const resetToken = generateSessionToken();
    const resetTokenHash = hashSessionToken(resetToken);
    db.markOtpVerifiedWithResetToken(
      'otp_reset_1',
      resetTokenHash,
      new Date(Date.now() + 900_000).toISOString()
    );

    const found = db.getOtpChallengeByResetTokenHash(resetTokenHash);
    assert.equal(found?.id, 'otp_reset_1');
    assert.ok(found?.verifiedAt);
    assert.equal(db.consumeOtpChallenge('otp_reset_1'), true);

    db.updateUserPassword(user.id, hashPassword('NewPassword2!'));
    db.deleteAllUserSessions(user.id);

    assert.equal(db.getSessionWithUser(tok1), null);
    assert.equal(db.getSessionWithUser(tok2), null);
    assert.equal(verifyPassword('NewPassword2!', db.getUserById(user.id)!.passwordHash), true);
    assert.equal(verifyPassword('OldPassword1!', db.getUserById(user.id)!.passwordHash), false);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
