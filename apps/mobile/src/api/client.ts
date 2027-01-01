/**
 * Typed HTTP client for the Ayna API.
 *
 * Every request adds a Bearer token from SecureStore.  Non-2xx responses
 * are thrown as ApiError with the HTTP status code so callers can branch on
 * 401 (invalid token) and 410 (trip ended).
 */
import type {
  CreateGroupBody,
  CreateGroupResponse,
  GetGroupResponse,
  JoinBody,
  JoinResponse,
  PositionPayload,
  UpdateGroupBody,
  UpdateMeBody,
} from '@ayna/shared';
import { API_URL } from '../config';
import { loadToken } from '../session/storage';

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ---------------------------------------------------------------------------
// Core request helper
// ---------------------------------------------------------------------------

async function request(
  method: string,
  path: string,
  body?: unknown,
  authed = true,
): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (authed) {
    const token = await loadToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  console.log('[api]', method, `${API_URL}${path}`);
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined;

  const data = await res.json() as unknown;

  if (!res.ok) {
    const message =
      (data as { error?: string }).error ?? `HTTP ${res.status}`;
    throw new ApiError(res.status, message);
  }

  return data;
}

// ---------------------------------------------------------------------------
// API surface
// ---------------------------------------------------------------------------

export const api = {
  async createGroup(body: CreateGroupBody): Promise<CreateGroupResponse> {
    const data = await request('POST', '/groups', body, false);
    return data as CreateGroupResponse;
  },

  async joinGroup(body: JoinBody): Promise<JoinResponse> {
    const data = await request('POST', '/groups/join', body, false);
    return data as JoinResponse;
  },

  async getGroup(): Promise<GetGroupResponse> {
    const data = await request('GET', '/group');
    return data as GetGroupResponse;
  },

  async putPosition(payload: PositionPayload): Promise<{ ignored?: boolean } | undefined> {
    const data = await request('PUT', '/me/position', payload);
    return data as { ignored?: boolean } | undefined;
  },

  async patchMe(body: UpdateMeBody): Promise<void> {
    await request('PATCH', '/me', body);
  },

  async patchGroup(body: UpdateGroupBody): Promise<void> {
    await request('PATCH', '/group', body);
  },

  async deleteMe(): Promise<void> {
    await request('DELETE', '/me');
  },
};
