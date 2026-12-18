import { z } from "zod";
import {
  AnalyticsOverviewResponse,
  AnalyticsOverviewResponseSchema,
  ChainAnalyticsResponse,
  ChainAnalyticsResponseSchema,
  DailyListResponse,
  DailyListResponseSchema,
  DatesResponse,
  DatesResponseSchema,
  EvidenceResponse,
  EvidenceResponseSchema,
  SkuSeriesResponse,
  SkuSeriesResponseSchema,
  StoreAnalyticsResponse,
  StoreAnalyticsResponseSchema,
  StoresResponse,
  StoresResponseSchema,
  UserProfile,
  UserProfileSchema,
} from "./schemas";

export class DataSourceError extends Error {
  readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "DataSourceError";
    this.status = status;
  }
}

export interface DataSource {
  readonly mode: "api" | "snapshot";
  getBannerText(): Promise<string | null>;
  getStores(): Promise<StoresResponse>;
  getDates(storeId: string): Promise<DatesResponse>;
  getList(storeId: string, date: string): Promise<DailyListResponse>;
  getSeries(
    storeId: string,
    skuId: string,
    endDate: string,
    days?: number,
  ): Promise<SkuSeriesResponse>;
  getEvidence(): Promise<EvidenceResponse | null>;
  getAnalyticsOverview(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<AnalyticsOverviewResponse>;
  getAnalyticsStore(
    storeId: string,
    dateFrom?: string,
    dateTo?: string,
  ): Promise<StoreAnalyticsResponse>;
  getAnalyticsChain(date?: string): Promise<ChainAnalyticsResponse>;
}

async function fetchParsed<T>(
  url: string,
  schema: z.ZodType<T>,
  allowNotFound = false,
): Promise<T | null> {
  const res = await fetch(url, { credentials: "include" });
  if (allowNotFound && res.status === 404) {
    return null;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Request failed with HTTP ${res.status}`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new DataSourceError(
      `Invalid response payload from ${url}: ${parsed.error.issues[0]?.message ?? "schema mismatch"}`,
      502,
    );
  }
  return parsed.data;
}

export class ApiDataSource implements DataSource {
  readonly mode = "api" as const;

  async getBannerText(): Promise<string | null> {
    return null;
  }

  async getStores(): Promise<StoresResponse> {
    const data = await fetchParsed("/api/v1/stores", StoresResponseSchema);
    if (!data) {
      throw new DataSourceError("No stores returned.", 404);
    }
    return data;
  }

  async getDates(storeId: string): Promise<DatesResponse> {
    const qs = new URLSearchParams({ store_id: storeId });
    const data = await fetchParsed(
      `/api/v1/dates?${qs.toString()}`,
      DatesResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("No prediction dates available.", 404);
    }
    return data;
  }

  async getList(storeId: string, date: string): Promise<DailyListResponse> {
    const qs = new URLSearchParams({ store_id: storeId, date });
    const data = await fetchParsed(
      `/api/v1/lists?${qs.toString()}`,
      DailyListResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("Daily list not found.", 404);
    }
    return data;
  }

  async getSeries(
    storeId: string,
    skuId: string,
    endDate: string,
    days = 60,
  ): Promise<SkuSeriesResponse> {
    const qs = new URLSearchParams({
      store_id: storeId,
      sku_id: skuId,
      end_date: endDate,
      days: String(days),
    });
    const data = await fetchParsed(
      `/api/v1/series?${qs.toString()}`,
      SkuSeriesResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("SKU series not found.", 404);
    }
    return data;
  }

  async getEvidence(): Promise<EvidenceResponse | null> {
    return fetchParsed("/api/v1/evidence", EvidenceResponseSchema, true);
  }

  async getAnalyticsOverview(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<AnalyticsOverviewResponse> {
    const qs = new URLSearchParams();
    if (dateFrom) qs.set("date_from", dateFrom);
    if (dateTo) qs.set("date_to", dateTo);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const data = await fetchParsed(
      `/api/v1/analytics/overview${suffix}`,
      AnalyticsOverviewResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("Analytics overview unavailable.", 404);
    }
    return data;
  }

  async getAnalyticsStore(
    storeId: string,
    dateFrom?: string,
    dateTo?: string,
  ): Promise<StoreAnalyticsResponse> {
    const qs = new URLSearchParams({ store_id: storeId });
    if (dateFrom) qs.set("date_from", dateFrom);
    if (dateTo) qs.set("date_to", dateTo);
    const data = await fetchParsed(
      `/api/v1/analytics/store?${qs.toString()}`,
      StoreAnalyticsResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("Store analytics unavailable.", 404);
    }
    return data;
  }

  async getAnalyticsChain(date?: string): Promise<ChainAnalyticsResponse> {
    const qs = new URLSearchParams();
    if (date) qs.set("date", date);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const data = await fetchParsed(
      `/api/v1/analytics/chain${suffix}`,
      ChainAnalyticsResponseSchema,
    );
    if (!data) {
      throw new DataSourceError("Chain analytics unavailable.", 404);
    }
    return data;
  }
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const res = await fetch("/api/v1/auth/me", { credentials: "include" });
  if (res.status === 401 || res.status === 403) {
    return null;
  }
  if (!res.ok) {
    throw new DataSourceError(
      `Auth check failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  const parsed = UserProfileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DataSourceError("Invalid user profile response.", 502);
  }
  return parsed.data;
}

export async function loginWithPassword(
  username: string,
  password: string,
): Promise<UserProfile> {
  const res = await fetch("/api/v1/auth/login", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Login failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  return UserProfileSchema.parse(raw);
}

export async function signupWithInvite(
  username: string,
  password: string,
  inviteCode: string,
): Promise<UserProfile> {
  const res = await fetch("/api/v1/auth/signup", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({ username, password, invite_code: inviteCode }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Sign up failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  return UserProfileSchema.parse(raw);
}

export async function logoutSession(): Promise<void> {
  await fetch("/api/v1/auth/logout", {
    method: "POST",
    credentials: "include",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
    },
  });
}

export interface AccessRequestResponse {
  request_id: string;
  username: string;
  status: string;
}

const AccessRequestResponseSchema = z.object({
  request_id: z.string(),
  username: z.string(),
  status: z.string(),
});

/**
 * Submit an unauthenticated access request (`POST /v1/auth/access-requests`).
 * Client NEVER sends role or store ids; admin assigns them upon approval.
 */
export async function submitAccessRequest(
  username: string,
  note: string,
): Promise<AccessRequestResponse> {
  const res = await fetch("/api/v1/auth/access-requests", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({ username, note }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Request failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  return AccessRequestResponseSchema.parse(raw);
}

/**
 * Redeem a one-time password reset token (`POST /v1/auth/password-reset/confirm`).
 */
export async function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<void> {
  const res = await fetch("/api/v1/auth/password-reset/confirm", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({ token, new_password: newPassword }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Password reset failed (HTTP ${res.status})`,
      res.status,
    );
  }
}
