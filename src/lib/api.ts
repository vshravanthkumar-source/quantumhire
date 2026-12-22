import type {
  AIStatusInfo,
  AppSettings,
  AuditLogEntry,
  Candidate,
  ChatConversation,
  ChatMessage,
  DashboardStats,
  Job,
  ScreeningResult,
  UserPublic,
  UserRole,
} from '../../shared/types.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  public code: string;
  public status: number;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api/v1${path}`, { ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const errObj = json?.error as { code?: string; message?: string } | undefined;
    throw new ApiError(
      errObj?.message || (typeof json?.message === 'string' ? json.message : `Request failed (${res.status})`),
      res.status,
      errObj?.code || 'HTTP_ERROR'
    );
  }
  return (json ?? {}) as T;
}

export interface AuthResponse {
  token: string;
  user: UserPublic;
  settings: AppSettings;
  aiStatus: AIStatusInfo;
}

export interface CandidateListItem {
  candidate: Candidate;
  bestScreening: ScreeningResult | null;
  screeningCount: number;
}

export interface ScreeningResultWithRefs extends ScreeningResult {
  candidate: Candidate;
  job: Job;
}

export interface UploadOutcome {
  fileName: string;
  status: 'parsed' | 'duplicate' | 'error';
  candidate?: Candidate;
  screening?: ScreeningResult;
  message?: string;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { name: string; email: string; password: string; title?: string }) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () =>
    request<{ user: UserPublic; settings: AppSettings; aiStatus: AIStatusInfo }>('/auth/me'),
  updateProfile: (payload: { name: string; title?: string }) =>
    request<{ user: UserPublic }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Dashboard
  getDashboardStats: () => request<DashboardStats>('/dashboard/stats'),

  // Jobs
  listJobs: () => request<{ jobs: Job[] }>('/jobs'),
  createJob: (payload: Partial<Job>) =>
    request<{ job: Job }>('/jobs', { method: 'POST', body: JSON.stringify(payload) }),
  updateJob: (id: string, payload: Partial<Job>) =>
    request<{ job: Job }>(`/jobs/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteJob: (id: string) => request<{ ok: boolean }>(`/jobs/${id}`, { method: 'DELETE' }),
  duplicateJob: (id: string) => request<{ job: Job }>(`/jobs/${id}/duplicate`, { method: 'POST' }),
  extractJobRequirements: (description: string) =>
    request<{
      extracted: {
        title?: string;
        mustHaveSkills: string[];
        niceToHaveSkills: string[];
        experienceMin: number;
        experienceMax: number;
        educationRequirement: string;
        customCriteria: string;
      };
    }>('/jobs/extract-requirements', {
      method: 'POST',
      body: JSON.stringify({ description }),
    }),

  // Candidates
  listCandidates: (params?: { q?: string; status?: string; jobId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    if (params?.jobId) qs.set('jobId', params.jobId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ candidates: CandidateListItem[] }>(`/candidates${suffix}`);
  },
  getCandidate: (id: string) =>
    request<{ candidate: Candidate; screenings: ScreeningResult[] }>(`/candidates/${id}`),
  updateCandidate: (id: string, payload: Record<string, unknown>) =>
    request<{ candidate: Candidate }>(`/candidates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCandidate: (id: string) =>
    request<{ ok: boolean }>(`/candidates/${id}`, { method: 'DELETE' }),
  uploadResumes: (files: File[], jobId?: string, autoScreen = false) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    if (jobId) form.append('jobId', jobId);
    if (autoScreen) form.append('autoScreen', 'true');
    return request<{ results: UploadOutcome[] }>('/candidates/upload', {
      method: 'POST',
      body: form,
    });
  },

  // Screening
  listScreeningResults: (jobId?: string) => {
    const qs = jobId && jobId !== 'all' ? `?jobId=${encodeURIComponent(jobId)}` : '';
    return request<{ results: ScreeningResultWithRefs[] }>(`/screening/results${qs}`);
  },
  runScreening: (jobId: string, candidateIds: string[]) =>
    request<{ taskId: string; total: number }>('/screening/run', {
      method: 'POST',
      body: JSON.stringify({ jobId, candidateIds }),
    }),
  saveDecision: (resultId: string, status: string, note: string) =>
    request<{ result: ScreeningResult; candidate: Candidate }>(`/screening/results/${resultId}/decision`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  // Compare
  compareCandidates: (candidateIds: string[], jobId?: string) =>
    request<{
      items: Array<{ candidate: Candidate; screening: ScreeningResult | null; job: Job | null }>;
      allSkills: string[];
    }>('/compare', {
      method: 'POST',
      body: JSON.stringify({ candidateIds, jobId }),
    }),

  // Chat
  listConversations: () => request<{ conversations: ChatConversation[] }>('/chat/conversations'),
  createConversation: (title?: string) =>
    request<{ conversation: ChatConversation }>('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  renameConversation: (id: string, title: string) =>
    request<{ conversation: ChatConversation }>(`/chat/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id: string) =>
    request<{ ok: boolean }>(`/chat/conversations/${id}`, { method: 'DELETE' }),
  listMessages: (conversationId: string) =>
    request<{ messages: ChatMessage[] }>(`/chat/conversations/${conversationId}/messages`),

  // Settings & admin
  getSettings: () =>
    request<{ settings: AppSettings; defaults: AppSettings; aiStatus: AIStatusInfo }>('/settings'),
  updateSettings: (partial: Partial<AppSettings>) =>
    request<{ settings: AppSettings; recalculatedCount: number; aiStatus: AIStatusInfo }>('/settings', {
      method: 'PUT',
      body: JSON.stringify(partial),
    }),
  testAI: () =>
    request<{ ok: boolean; latencyMs?: number; model: string; message: string; aiStatus: AIStatusInfo }>(
      '/settings/test-ai',
      { method: 'POST' }
    ),
  resetDemo: () => request<{ ok: boolean; stats: DashboardStats }>('/settings/reset-demo', { method: 'POST' }),
  getAuditLogs: () => request<{ logs: AuditLogEntry[] }>('/settings/audit'),
  listUsers: () => request<{ users: UserPublic[] }>('/settings/users'),
  updateUserRole: (id: string, role: UserRole) =>
    request<{ user: UserPublic }>(`/settings/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
};

export async function downloadAuthenticatedFile(path: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(`/api/v1${path}`, { headers });
  if (!res.ok) {
    throw new ApiError('Export failed. Please try again.', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function streamScreeningProgress(
  taskId: string,
  onEvent: (data: {
    id: string;
    total: number;
    completed: number;
    currentCandidate: string;
    status: 'running' | 'completed' | 'failed';
    results: Array<{ candidateId: string; name: string; score?: number; error?: string }>;
    error?: string;
  }) => void,
  signal?: AbortSignal
): Promise<void> {
  const headers = new Headers();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(`/api/v1/screening/progress/${encodeURIComponent(taskId)}`, {
    headers,
    signal,
  });
  if (!res.ok || !res.body) {
    throw new ApiError('Could not subscribe to screening progress.', res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(6)));
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}

export async function streamChatMessage(
  conversationId: string,
  content: string,
  pageContext: { page?: string; jobId?: string; candidateId?: string } | undefined,
  handlers: {
    onUserMessage?: (msg: ChatMessage) => void;
    onStatus?: (text: string) => void;
    onTool?: (tool: string) => void;
    onDelta?: (chunk: string) => void;
    onDone?: (payload: { message: ChatMessage; conversation: ChatConversation }) => void;
    onError?: (message: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

  const res = await fetch(`/api/v1/chat/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ content, pageContext }),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Assistant request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: { message?: string } };
      if (err.error?.message) msg = err.error.message;
    } catch {
      // Ignore parse failure
    }
    throw new ApiError(msg, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      let eventName = 'message';
      let dataStr = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event: ')) eventName = line.slice(7).trim();
        if (line.startsWith('data: ')) dataStr += line.slice(6);
      }
      if (!dataStr) continue;
      let payload: unknown;
      try {
        payload = JSON.parse(dataStr);
      } catch {
        continue;
      }
      if (eventName === 'user_message') handlers.onUserMessage?.(payload as ChatMessage);
      if (eventName === 'status') handlers.onStatus?.((payload as { text: string }).text);
      if (eventName === 'tool') handlers.onTool?.((payload as { tool: string }).tool);
      if (eventName === 'delta') handlers.onDelta?.((payload as { chunk: string }).chunk);
      if (eventName === 'done') {
        handlers.onDone?.(payload as { message: ChatMessage; conversation: ChatConversation });
      }
      if (eventName === 'error') {
        handlers.onError?.((payload as { message: string }).message);
      }
    }
  }
}
