/**
 * Thin fetch wrapper for the Express backend.
 *
 * Collapses the boilerplate that used to be copy-pasted across the store and
 * every component: resolve `NEXT_PUBLIC_API_URL`, attach the JWT, set JSON
 * headers, parse the body, and throw the server's `{ error }` message on a
 * non-2xx response. Behaviour is intentionally identical to the hand-rolled
 * versions it replaces.
 */
import { t } from "@/i18n";
import { getAuthToken } from "./auth";

/** Error thrown for any non-2xx response; carries the HTTP status + body. */
export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

/** Backend base URL (trailing slash trimmed), or throw if not configured. */
export function getApiBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_API_URL;
  if (!url) throw new ApiError(t("errors.apiNotConfigured"), 0);
  return sameSiteBase(url.replace(/\/$/, ""));
}

/**
 * The site answers on both `pugbug.fun` and `www.pugbug.fun`, but the API's
 * CORS allows only the configured origin — so a browser that remembered the
 * `www` address had every request blocked and could not even sign in ("Failed
 * to fetch"). nginx serves `/api` on every host name of the site, so when the
 * page is the same site under another name, call the API on the page's own
 * origin: same-origin needs no CORS at all. Any other origin (local dev on
 * :3000 against :4000) is left as configured.
 */
function sameSiteBase(base: string): string {
  if (typeof window === "undefined") return base;
  try {
    const api = new URL(base);
    const page = window.location;
    const bare = (host: string) => host.replace(/^www\./, "");
    if (
      api.origin !== page.origin &&
      api.protocol === page.protocol &&
      api.port === page.port &&
      bare(api.hostname) === bare(page.hostname)
    ) {
      return page.origin;
    }
  } catch {
    // An unparseable base is reported by the request itself.
  }
  return base;
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** JSON body; serialized and sent with a JSON Content-Type. */
  body?: unknown;
  /** Multipart body; sent as-is (no JSON Content-Type). */
  formData?: FormData;
  /**
   * Auth behaviour:
   *  - `true`  → attach the token, throw if missing (protected route)
   *  - `false` → never attach a token (public route)
   *  - omitted → attach the token only if one is present
   */
  auth?: boolean;
  /** Message thrown when `auth: true` and no token is present. Pass a
   *  translated string — these surface in toasts. */
  authError?: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Passed through to `fetch` (e.g. "include" to send cookies). */
  credentials?: RequestCredentials;
}

/**
 * Fetch `path` (absolute, or a `/api/...` path joined onto the base URL) and
 * return the parsed JSON. Returns `undefined` for 204 responses. Throws
 * {@link ApiError} on a non-2xx status.
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    formData,
    auth,
    authError,
    signal,
    headers = {},
    credentials,
  } = options;

  const finalHeaders: Record<string, string> = { ...headers };

  const token = getAuthToken();
  if (auth === true && !token) {
    throw new ApiError(authError ?? t("errors.loginRequired"), 401);
  }
  if (token && auth !== false) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  let payload: BodyInit | undefined;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    finalHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const url = /^https?:\/\//.test(path) ? path : `${getApiBaseUrl()}${path}`;
  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: payload,
    signal,
    credentials,
    // Never answer from the HTTP cache — some TV browsers otherwise keep
    // returning the first response, freezing the orders board.
    cache: "no-store",
  });

  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : t("errors.requestFailed", { status: response.status });
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}
