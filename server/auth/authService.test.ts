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

    const adminList = db.listAssessments(undefined, { userId: u1.id, isAdmin: true }).map((a) => a.id);
    assert.deepEqual(new Set(adminList), new Set(['a_legacy', 'a_u1']));

    const memberList = db.listAssessments(undefined, { userId: u2.id, isAdmin: false }).map((a) => a.id);
    assert.deepEqual(memberList, ['a_u2']);
    assert.equal(db.getAssessmentById('a_u1', { userId: u2.id, isAdmin: false }), null);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
