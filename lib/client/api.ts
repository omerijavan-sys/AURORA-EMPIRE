export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; key?: string; admin?: string } = {},
): Promise<T> {
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["Content-Type"] = "application/json";
  if (options.key) headers.Authorization = `Bearer ${options.key}`;
  if (options.admin) headers["x-admin-key"] = options.admin;

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers,
      body: method === "GET" ? undefined : JSON.stringify(options.body ?? {}),
      signal: abort.signal,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "offline", "No connection. Check your network and try again.");
  } finally {
    clearTimeout(timer);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!response.ok || data === null) {
    throw new ApiError(response.status, data?.error ?? "server", data?.message ?? "Something broke. Try again.");
  }
  return data;
}

export const problem = (error: unknown) => (error instanceof Error ? error.message : "Something broke. Try again.");
