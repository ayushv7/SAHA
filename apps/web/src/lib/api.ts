import { useNetwork } from '../stores/network';
import type {
  ChapterDetail,
  ChapterSummary,
  DiagramSet,
  HealthResponse,
  Quiz,
  QuizAttempt,
  SessionStatus,
  SessionSummary,
  SyncResult,
  TutorPack,
} from '@saha/shared';

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }

  /** True when the server could not be reached at all (or the demo switch says offline). */
  get offline(): boolean {
    return this.status === 0;
  }
}

function describeDetail(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const { detail } = body;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return 'Some fields are missing or invalid.';
  }
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const network = useNetwork.getState();
  if (network.demo === 'offline') {
    throw new ApiRequestError(
      'You are offline (demo network switch). This needs the school server.',
      0,
    );
  }
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    network.setServerReachable(false);
    throw new ApiRequestError(
      'Cannot reach the school server. Check the network and try again.',
      0,
    );
  }
  network.setServerReachable(true);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiRequestError(
      describeDetail(body, `The server answered ${response.status} ${response.statusText}.`),
      response.status,
    );
  }
  return body as T;
}

const jsonInit = (method: string, body: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  ...(signal ? { signal } : {}),
});

export const api = {
  health: (signal?: AbortSignal) =>
    request<HealthResponse>('/api/health', signal ? { signal } : {}),
  chapters: (signal?: AbortSignal) =>
    request<ChapterSummary[]>('/api/chapters', signal ? { signal } : {}),
  chapter: (id: number, signal?: AbortSignal) =>
    request<ChapterDetail>(`/api/chapters/${id}`, signal ? { signal } : {}),
  tutorPack: (chapterId: number, signal?: AbortSignal) =>
    request<TutorPack>(`/api/chapters/${chapterId}/tutor`, signal ? { signal } : {}),
  diagrams: (chapterId: number, signal?: AbortSignal) =>
    request<DiagramSet>(`/api/chapters/${chapterId}/diagrams`, signal ? { signal } : {}),
  quiz: (chapterId: number, signal?: AbortSignal) =>
    request<Quiz>(`/api/chapters/${chapterId}/quiz`, signal ? { signal } : {}),
  syncAttempts: (attempts: QuizAttempt[]) =>
    request<SyncResult>('/api/quiz-attempts', jsonInit('POST', attempts)),
  uploadChapter: (form: FormData) =>
    request<ChapterDetail>('/api/chapters', { method: 'POST', body: form }),
  sessions: (status: SessionStatus, signal?: AbortSignal) =>
    request<SessionSummary[]>(`/api/sessions?status=${status}`, signal ? { signal } : {}),
  session: (id: number, signal?: AbortSignal) =>
    request<SessionSummary>(`/api/sessions/${id}`, signal ? { signal } : {}),
  startSession: (chapterId: number) =>
    request<SessionSummary>('/api/sessions', jsonInit('POST', { chapter_id: chapterId })),
  endSession: (id: number) =>
    request<SessionSummary>(`/api/sessions/${id}/end`, { method: 'POST' }),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
