/**
 * Typed HTTP client for the Ayna API.
 *
 * Every request adds a Bearer token from SecureStore.  Non-2xx responses
 * are thrown as ApiError with the HTTP status code so callers can branch on
 * 401 (invalid token) and 410 (trip ended).
 */
import type {
  AddNoPhoneBody,
  CreateGroupBody,
  CreateGroupResponse,
  GetGroupResponse,
  JoinBody,
  JoinResponse,
  LostBody,
  MeetingPointBody,
  MemberView,
  PositionPayload,
  PushTokenBody,
  UpdateGroupBody,
  UpdateMeBody,
  UpdateMemberBody,
} from "@ayna/shared";
import { API_URL } from "../config";
import { loadToken } from "../session/storage";

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ---------------------------------------------------------------------------
// Human-readable messages for non-JSON error responses (proxies, tunnels, …)
// ---------------------------------------------------------------------------

function apiErrorMessage(status: number): string {
  if (status === 0 || status >= 500) {
    return "Cannot reach the server. Check your connection and try again.";
  }
  if (status === 404) {
    return "Not found.";
  }
  if (status === 401 || status === 403) {
    return "Not authorised.";
  }
  return `Unexpected server response (HTTP ${status}).`;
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
    "Content-Type": "application/json",
    // Bypass the ngrok browser-warning interstitial page in dev tunnels.
    // This header is a no-op on any real server.
    "ngrok-skip-browser-warning": "any",
  };

  if (authed) {
    const token = await loadToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  }

  console.log("[api]", method, `${API_URL}${path}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, apiErrorMessage(0));
  }

  if (res.status === 204) return undefined;

  // Only attempt JSON parsing when the response actually claims to be JSON.
  // Any proxy or tunnel that returns an HTML error page (Content-Type: text/html)
  // would otherwise throw "JSON Parse error: Unexpected character: <".
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    if (!res.ok) {
      // Log the raw body for debugging but don't surface HTML to the user.
      const body = await res.text();
      console.warn(`[api] non-JSON error ${res.status}:`, body.slice(0, 400));
      throw new ApiError(res.status, apiErrorMessage(res.status));
    }
    return undefined;
  }

  const data = (await res.json()) as unknown;

  if (!res.ok) {
    const message = (data as { error?: string }).error ?? `HTTP ${res.status}`;
    throw new ApiError(res.status, message);
  }

  return data;
}

// ---------------------------------------------------------------------------
// API surface
// ---------------------------------------------------------------------------

export const api = {
  async createGroup(body: CreateGroupBody): Promise<CreateGroupResponse> {
    const data = await request("POST", "/groups", body, false);
    return data as CreateGroupResponse;
  },

  async joinGroup(body: JoinBody): Promise<JoinResponse> {
    const data = await request("POST", "/groups/join", body, false);
    return data as JoinResponse;
  },

  async getGroup(): Promise<GetGroupResponse> {
    const data = await request("GET", "/group");
    return data as GetGroupResponse;
  },

  async putPosition(payload: PositionPayload): Promise<{ ignored?: boolean } | undefined> {
    const data = await request("PUT", "/me/position", payload);
    return data as { ignored?: boolean } | undefined;
  },

  async patchMe(body: UpdateMeBody): Promise<void> {
    await request("PATCH", "/me", body);
  },

  async patchGroup(body: UpdateGroupBody): Promise<void> {
    await request("PATCH", "/group", body);
  },

  async deleteMe(): Promise<void> {
    await request("DELETE", "/me");
  },

  async putPushToken(body: PushTokenBody): Promise<void> {
    await request("PUT", "/me/push-token", body);
  },

  async postLost(body: LostBody): Promise<{ lost_at: number | null; recipients: number }> {
    const data = await request("POST", "/me/lost", body);
    return data as { lost_at: number | null; recipients: number };
  },

  async deleteMyLost(): Promise<void> {
    await request("DELETE", "/me/lost");
  },

  async deleteMemberLost(id: number): Promise<void> {
    await request("DELETE", `/members/${id}/lost`);
  },

  async findMember(id: number): Promise<{ result: "sent" | "unavailable" }> {
    const data = await request("POST", `/members/${id}/find`);
    return data as { result: "sent" | "unavailable" };
  },

  async putMeetingPoint(body: MeetingPointBody): Promise<void> {
    await request("PUT", "/group/meeting-point", body);
  },

  async deleteMeetingPoint(): Promise<void> {
    await request("DELETE", "/group/meeting-point");
  },

  async startHeadcount(): Promise<void> {
    await request("POST", "/group/headcount");
  },

  async endHeadcount(): Promise<void> {
    await request("DELETE", "/group/headcount");
  },

  async checkInSelf(): Promise<void> {
    await request("POST", "/me/headcount");
  },

  async markMemberHere(id: number): Promise<void> {
    await request("POST", `/members/${id}/headcount`);
  },

  async unmarkMemberHere(id: number): Promise<void> {
    await request("DELETE", `/members/${id}/headcount`);
  },

  async addNoPhoneMember(body: AddNoPhoneBody): Promise<MemberView> {
    const data = await request("POST", "/members", body);
    return (data as { member: MemberView }).member;
  },

  async deleteMember(id: number): Promise<void> {
    await request("DELETE", `/members/${id}`);
  },

  async patchMember(id: number, body: UpdateMemberBody): Promise<void> {
    await request("PATCH", `/members/${id}`, body);
  },
};
