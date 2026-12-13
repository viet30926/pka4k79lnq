import type { Context } from 'hono';
import type { ZodType, infer as zInfer } from 'zod';
import type { AppEnv } from '../env';

export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 503,
    message: string,
    public code?: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const nowIso = () => new Date().toISOString();

export function clientIp(c: Context<AppEnv>): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown';
}

export function formatZodIssues(error: { issues: { path: PropertyKey[]; message: string }[] }): ApiError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    fields[key] ??= issue.message;
  }
  const first = error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.';
  return new ApiError(400, first, 'VALIDATION', fields);
}

export function parseWith<S extends ZodType>(schema: S, data: unknown): zInfer<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw formatZodIssues(result.error);
  return result.data as zInfer<S>;
}

export async function parseJson<S extends ZodType>(c: Context<AppEnv>, schema: S): Promise<zInfer<S>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError(400, 'Dữ liệu gửi lên không hợp lệ.', 'BAD_JSON');
  }
  return parseWith(schema, body);
}

export function intParam(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Escapes LIKE wildcards so user input is matched literally (used with ESCAPE '\'). */
export function likePattern(input: string): string {
  return `%${input.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}
