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

/** Next free `hs<N>` number: one above the highest number ever issued. */
async function nextStudentNumber(env: Env): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT MAX(CAST(SUBSTR(username, 3) AS INTEGER)) AS n FROM users WHERE role = 'STUDENT' AND username GLOB 'hs[0-9]*'",
  ).first<{ n: number | null }>();
  return (row?.n ?? 0) + 1;
}

/** Creates the user + student rows atomically. The plaintext password is returned only to the caller. */
export async function createStudentAccount(env: Env, input: StudentInput): Promise<CreatedStudent> {
  const password = generatePassword(10);
  const hash = await hashPassword(password, env.PBKDF2_ITERATIONS);
  const userId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const now = nowIso();
  let number = await nextStudentNumber(env);
  for (let attempt = 0; ; attempt++) {
    const username = `hs${number}`;
    try {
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
    } catch (e) {
      // Another request took this number at the same moment: try the next one.
      if (attempt >= 5 || !/UNIQUE/i.test(String(e))) throw e;
      number = Math.max(number + 1, await nextStudentNumber(env));
    }
  }
}
