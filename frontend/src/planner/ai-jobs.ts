import { request, ApiError } from '../api';
type Post = <T>(path: string, body: unknown, signal?: AbortSignal) => Promise<T>;
type Job<T> = {
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  stage: string;
  stages?: string[];
  result?: T;
  error?: { message: string };
};
export async function runAIJob<T>(
  post: Post,
  body: Record<string, unknown>,
  requestId: string,
  signal: AbortSignal,
  onProgress: (stage: string, stages: string[]) => void,
  onTerminal: () => void,
): Promise<T> {
  let jobId: string | undefined;
  const combined = AbortSignal.any([signal, AbortSignal.timeout(720000)]);
  const cancel = () => {
    onTerminal();
    void post('/planning/cancel', jobId ? { job_id: jobId } : { request_id: requestId }).catch(
      () => {},
    );
  };
  combined.addEventListener('abort', cancel, { once: true });
  try {
    const started = await post<{ job_id: string }>(
      '/planning/jobs',
      { ...body, request_id: requestId },
      combined,
    );
    if (!/^[a-f0-9]{48}$/.test(started.job_id))
      throw new Error('The AI request could not be opened. Your trip is unchanged.');
    jobId = started.job_id;
    while (!combined.aborted) {
      const job = await request<Job<T>>(`/planning/job?id=${jobId}`, { signal: combined });
      if (job.status === 'succeeded' && job.result) {
        onTerminal();
        return job.result;
      }
      if (job.status === 'failed' || job.status === 'cancelled') {
        onTerminal();
        throw new Error(job.error?.message ?? 'AI planning was cancelled. Your trip is unchanged.');
      }
      if (!['queued', 'running'].includes(job.status))
        throw new Error('The AI progress could not be read. Retry to resume this request.');
      onProgress(
        job.stage,
        Array.isArray(job.stages) ? job.stages.filter((x) => typeof x === 'string') : [],
      );
      await new Promise<void>((resolve, reject) => {
        const done = () => {
          clearTimeout(timer);
          combined.removeEventListener('abort', aborted);
          resolve();
        };
        const aborted = () => {
          clearTimeout(timer);
          combined.removeEventListener('abort', aborted);
          reject(new Error('AI planning was cancelled. Your trip is unchanged.'));
        };
        const timer = setTimeout(done, 1000);
        combined.addEventListener('abort', aborted, { once: true });
      });
    }
    throw new Error('AI planning was cancelled. Your trip is unchanged.');
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) onTerminal();
    if (combined.aborted)
      throw new Error(
        signal.aborted
          ? 'AI planning was cancelled. Your trip is unchanged.'
          : 'AI planning took too long. Your current trip and answers are unchanged.',
      );
    throw error;
  } finally {
    combined.removeEventListener('abort', cancel);
  }
}
