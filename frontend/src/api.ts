export type User = { user_id: number; full_name: string; email: string };
export type Session = {
  user: User | null;
  csrf_token: string;
  google_client_id?: string | null;
  password_reset?: boolean;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  options: { body?: unknown; token?: string; signal?: AbortSignal } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal
        ? AbortSignal.any([
            options.signal,
            AbortSignal.timeout(
              ['/planning/discover', '/planning/edit'].includes(path) ? 30000 : 15000,
            ),
          ])
        : AbortSignal.timeout(
            ['/planning/discover', '/planning/edit'].includes(path) ? 30000 : 15000,
          ),
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined
          ? { 'Content-Type': 'application/json', 'X-CSRF-Token': options.token ?? '' }
          : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError('We could not connect. Check your connection and try again.', 0);
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError('We could not load this page. Please try again shortly.', response.status);
  }
  if (!response.ok) {
    throw new ApiError(
      result.error?.message ?? 'Something went wrong. Please try again.',
      response.status,
      result.error?.fields ?? {},
    );
  }
  return result as T;
}
