import type {
  AssessmentRecord,
  AuthMeResponse,
  AuthResponse,
  AuthUser,
  ChangePasswordPayload,
  ConsistencyReport,
  EvaluationCase,
  EvaluationCaseResult,
  EvaluationRunRecord,
  ForgotPasswordRequestPayload,
  ForgotPasswordResetPayload,
  ForgotPasswordVerifyPayload,
  ForgotPasswordVerifyResponse,
  IngestOutcome,
  LoginPayload,
  OtpChallengeResponse,
  OverviewResponse,
  PipelineTrace,
  PolicyDocument,
  PolicyTextResponse,
  SignupOtpRequestPayload,
  SignupPayload,
  UpdateProfilePayload,
} from '../types';

// In-memory session token fallback (never stored in localStorage/sessionStorage).
// Primary session persistence is via HttpOnly server cookie.
let inMemoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setInMemoryAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'PolicyGuard');
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  }).catch(() => {
    throw new Error('Could not reach the server. Please check your connection and try again.');
  });
}

async function parseJsonResponse<T>(res: Response, skipAuthRedirect = false): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  let data: Record<string, unknown> | null = null;
  if (contentType.includes('application/json')) {
    data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } else {
    const rawText = await res.text().catch(() => '');
    const trimmed = rawText.trim();
    const looksLikeHtml = trimmed.startsWith('<!') || trimmed.startsWith('<html') || /<\/\w+>/.test(trimmed);
    data = looksLikeHtml || !trimmed ? null : { error: trimmed.slice(0, 220) };
  }
  if (!res.ok) {
    if (res.status === 401 && !skipAuthRedirect) {
      inMemoryToken = null;
      onUnauthorizedHandler?.();
    }
    const serverMsg = data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : null;
    const err = new Error(
      serverMsg ||
        (res.status >= 500
          ? 'The server is temporarily unavailable. Please try again in a moment.'
          : `Request could not be completed (${res.status}). Please try again.`)
    ) as Error & { code?: string; status?: number };
    if (data && typeof data.code === 'string') err.code = data.code;
    err.status = res.status;
    throw err;
  }
  if (data === null) {
    throw new Error('Received an unexpected response from the server. Please refresh and try again.');
  }
  return data as T;
}

export const api = {
  // Authentication
  authMe(): Promise<AuthMeResponse> {
    return authFetch('/api/auth/me').then((r) => parseJsonResponse<AuthMeResponse>(r, true));
  },

  requestSignupOtp(payload: SignupOtpRequestPayload): Promise<OtpChallengeResponse> {
    return authFetch('/api/auth/signup/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<OtpChallengeResponse>(r, true));
  },

  async signup(payload: SignupPayload): Promise<AuthResponse> {
    const res = await authFetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<AuthResponse>(res, true);
    if (data.token) setInMemoryAuthToken(data.token);
    return data;
  },

  forgotPasswordRequest(payload: ForgotPasswordRequestPayload): Promise<OtpChallengeResponse> {
    return authFetch('/api/auth/forgot-password/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<OtpChallengeResponse>(r, true));
  },

  forgotPasswordVerify(payload: ForgotPasswordVerifyPayload): Promise<ForgotPasswordVerifyResponse> {
    return authFetch('/api/auth/forgot-password/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<ForgotPasswordVerifyResponse>(r, true));
  },

  forgotPasswordReset(payload: ForgotPasswordResetPayload): Promise<{ ok: boolean; message: string }> {
    return authFetch('/api/auth/forgot-password/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<{ ok: boolean; message: string }>(r, true));
  },

  async login(payload: LoginPayload): Promise<AuthResponse> {
    const res = await authFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<AuthResponse>(res, true);
    if (data.token) setInMemoryAuthToken(data.token);
    return data;
  },

  async logout(): Promise<void> {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setInMemoryAuthToken(null);
    }
  },

  updateProfile(payload: UpdateProfilePayload): Promise<{ user: AuthUser }> {
    return authFetch('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<{ user: AuthUser }>(r));
  },

  changePassword(payload: ChangePasswordPayload): Promise<{ ok: boolean }> {
    return authFetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => parseJsonResponse<{ ok: boolean }>(r));
  },

  // Workspace data
  getOverview(): Promise<OverviewResponse> {
    return authFetch('/api/overview').then((r) => parseJsonResponse<OverviewResponse>(r));
  },

  listPolicies(): Promise<{ documents: PolicyDocument[]; consistency: ConsistencyReport; isSeeding: boolean }> {
    return authFetch('/api/policies').then((r) =>
      parseJsonResponse<{ documents: PolicyDocument[]; consistency: ConsistencyReport; isSeeding: boolean }>(r)
    );
  },

  policyFileUrl(id: string, download = false): string {
    const base = `/api/policies/${encodeURIComponent(id)}/file`;
    return download ? `${base}?download=1` : base;
  },

  async fetchPolicyBlob(id: string): Promise<Blob> {
    const res = await authFetch(api.policyFileUrl(id));
    if (!res.ok) {
      if (res.status === 401) {
        inMemoryToken = null;
        onUnauthorizedHandler?.();
      }
      const err = await res.json().catch(() => ({ error: 'Could not load PDF file.' }));
      throw new Error(err.error || 'Could not load PDF file.');
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('pdf')) {
      throw new Error('Server did not return a valid PDF file.');
    }
    return res.blob();
  },

  async downloadPolicyPdf(id: string, filename: string): Promise<void> {
    const blob = await api.fetchPolicyBlob(id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  getPolicyText(id: string): Promise<PolicyTextResponse> {
    return authFetch(`/api/policies/${encodeURIComponent(id)}/text`).then((r) =>
      parseJsonResponse<PolicyTextResponse>(r)
    );
  },

  uploadPolicies(files: File[]): Promise<{
    outcomes: IngestOutcome[];
    documents: PolicyDocument[];
    consistency: ConsistencyReport;
  }> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    return authFetch('/api/policies/upload', { method: 'POST', body: formData }).then((r) =>
      parseJsonResponse<{ outcomes: IngestOutcome[]; documents: PolicyDocument[]; consistency: ConsistencyReport }>(r)
    );
  },

  seedSamples(): Promise<{
    status: { total: number; newlyIndexed: number; skipped: number; failed: number; errors: string[] };
    documents: PolicyDocument[];
    consistency: ConsistencyReport;
  }> {
    return authFetch('/api/policies/seed-samples', { method: 'POST' }).then((r) => parseJsonResponse(r));
  },

  reindexPolicy(id: string): Promise<{
    outcome: IngestOutcome;
    documents: PolicyDocument[];
    consistency: ConsistencyReport;
  }> {
    return authFetch(`/api/policies/${encodeURIComponent(id)}/reindex`, { method: 'POST' }).then((r) =>
      parseJsonResponse(r)
    );
  },

  deletePolicy(id: string): Promise<{
    deleted: boolean;
    filename?: string;
    outdatedCount: number;
    documents: PolicyDocument[];
    consistency: ConsistencyReport;
  }> {
    return authFetch(`/api/policies/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) =>
      parseJsonResponse(r)
    );
  },

  assessProposal(proposal: string): Promise<PipelineTrace> {
    return authFetch('/api/assess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal }),
    }).then((r) => parseJsonResponse<PipelineTrace>(r));
  },

  inspectPipeline(proposal: string, persist = false): Promise<PipelineTrace> {
    return authFetch('/api/pipeline/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal, persist }),
    }).then((r) => parseJsonResponse<PipelineTrace>(r));
  },

  listHistory(params: { search?: string; verdict?: string; outdated?: string }): Promise<{ assessments: AssessmentRecord[] }> {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.verdict) qs.set('verdict', params.verdict);
    if (params.outdated) qs.set('outdated', params.outdated);
    const url = qs.toString() ? `/api/history?${qs.toString()}` : '/api/history';
    return authFetch(url).then((r) => parseJsonResponse<{ assessments: AssessmentRecord[] }>(r));
  },

  getAssessment(id: string): Promise<AssessmentRecord> {
    return authFetch(`/api/history/${encodeURIComponent(id)}`).then((r) => parseJsonResponse<AssessmentRecord>(r));
  },

  exportHistoryCsvUrl(params: { search?: string; verdict?: string; outdated?: string }): string {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.verdict) qs.set('verdict', params.verdict);
    if (params.outdated) qs.set('outdated', params.outdated);
    return qs.toString() ? `/api/history/export.csv?${qs.toString()}` : '/api/history/export.csv';
  },

  async downloadHistoryCsv(params: { search?: string; verdict?: string; outdated?: string }): Promise<void> {
    const res = await authFetch(api.exportHistoryCsvUrl(params));
    if (!res.ok) {
      if (res.status === 401) {
        inMemoryToken = null;
        onUnauthorizedHandler?.();
      }
      throw new Error('Could not export history CSV.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'policyguard_assessment_history.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  getEvaluationSuite(): Promise<{
    cases: EvaluationCase[];
    counts: Record<string, number>;
    latestRun: EvaluationRunRecord | null;
    runs: Array<{
      id: string;
      createdAt: string;
      model: string;
      promptVersion: string;
      status: string;
      suiteSize: number;
      metrics: EvaluationRunRecord['metrics'];
    }>;
  }> {
    return authFetch('/api/evaluation/suite').then((r) => parseJsonResponse(r));
  },

  async runEvaluationStream(
    limit: number | undefined,
    handlers: {
      onStart?: (total: number) => void;
      onProgress?: (done: number, total: number, result: EvaluationCaseResult) => void;
      onDone?: (run: EvaluationRunRecord) => void;
      onError?: (error: string) => void;
    }
  ): Promise<void> {
    const res = await authFetch('/api/evaluation/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(limit ? { limit } : {}),
    });

    if (!res.ok) {
      if (res.status === 401) {
        inMemoryToken = null;
        onUnauthorizedHandler?.();
      }
      const errData = await res.json().catch(() => ({ error: `Evaluation failed (${res.status}).` }));
      throw new Error(errData.error || `Evaluation failed (${res.status}).`);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('Streaming response unavailable.');
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const evt = JSON.parse(line) as {
          type: 'start' | 'progress' | 'done' | 'error';
          total?: number;
          done?: number;
          result?: EvaluationCaseResult;
          run?: EvaluationRunRecord;
          error?: string;
        };
        if (evt.type === 'start' && evt.total !== undefined) handlers.onStart?.(evt.total);
        else if (evt.type === 'progress' && evt.done !== undefined && evt.total !== undefined && evt.result) {
          handlers.onProgress?.(evt.done, evt.total, evt.result);
        } else if (evt.type === 'done' && evt.run) handlers.onDone?.(evt.run);
        else if (evt.type === 'error' && evt.error) handlers.onError?.(evt.error);
      }
    }
  },
};
