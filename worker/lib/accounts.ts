import type { StudentInput } from '../../shared/schemas';
import type { Env } from '../env';
import { generatePassword, hashPassword } from './crypto';
import { nowIso } from './http';

export interface CreatedStudent {
  studentId: string;
  userId: string;
  username: string;
  password: string;
}

/** Lower-case, diacritic-free, space-free form used to compare names and build usernames. */
export function nameKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Keys (name + class) of all existing students in a class, loaded once per request. */
export async function loadStudentKeys(env: Env, className: string): Promise<Set<string>> {
  const { results } = await env.DB.prepare('SELECT full_name AS n FROM students WHERE class_name = ?').bind(className).all<{ n: string }>();
  return new Set(results.map((r) => nameKey(r.n)));
}

async function uniqueUsername(env: Env, fullName: string): Promise<string> {
  let base = nameKey(fullName).slice(0, 24);
  if (base.length < 3) base = `hs${base}`;
  const { results } = await env.DB.prepare('SELECT username FROM users WHERE username LIKE ?').bind(`${base}%`).all<{ username: string }>();
  const taken = new Set(results.map((r) => r.username));
  for (let i = 1; i <= 500; i++) {
    const candidate = i === 1 ? base : `${base}${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}${generatePassword(6).toLowerCase()}`;
}

/** Creates the user + student rows atomically. The plaintext password is returned only to the caller. */
export async function createStudentAccount(env: Env, input: StudentInput): Promise<CreatedStudent> {
  const username = await uniqueUsername(env, input.fullName);
  const password = generatePassword(10);
  const hash = await hashPassword(password, env.PBKDF2_ITERATIONS);
  const userId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, username, password_hash, role, full_name, status, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, 'STUDENT', ?, 'ACTIVE', 1, ?, ?)`,
    ).bind(userId, username, hash, input.fullName, now, now),
    // student_number is a legacy NOT NULL UNIQUE column (see migration 0003); the id keeps it unique.
    env.DB.prepare(
      `INSERT INTO students (id, user_id, student_number, full_name, class_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(studentId, userId, studentId, input.fullName, input.className, now, now),
  ]);
  return { studentId, userId, username, password };
}
