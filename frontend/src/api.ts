export type User = {
  user_id: number;
  full_name: string;
  email: string;
  /** False until the address is confirmed by the emailed link. */
  email_verified?: boolean;
  /** Changes whenever the profile picture does; null while the default picture shows. */
  avatar_version?: number | null;
  /** The account can sign in with Google. */
  google?: boolean;
};
/** Source lookups and edits can take a while; everything else should answer quickly. */
function timeoutFor(path: string) {
  if (path === '/planning/discover') return 50000;
  if (path === '/planning/edit' || path === '/hotels/pick') return 30000;
  return 15000;
}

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
        ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutFor(path))])
        : AbortSignal.timeout(timeoutFor(path)),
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
