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

export function normalizeStudentNumber(value: string): string {
  return value.trim().toUpperCase();
}

async function uniqueUsername(env: Env, studentNumber: string): Promise<string> {
  const base = `hs${studentNumber.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const hit = await env.DB.prepare('SELECT 1 AS x FROM users WHERE username = ?').bind(candidate).first();
    if (!hit) return candidate;
  }
  return `${base}-${generatePassword(6).toLowerCase()}`;
}

export async function studentNumberExists(env: Env, studentNumber: string, exceptStudentId?: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT id FROM students WHERE student_number = ?')
    .bind(normalizeStudentNumber(studentNumber))
    .first<{ id: string }>();
  return !!row && row.id !== exceptStudentId;
}

/** Creates the user + student rows atomically. The plaintext password is returned only to the caller. */
export async function createStudentAccount(env: Env, input: StudentInput): Promise<CreatedStudent> {
  const studentNumber = normalizeStudentNumber(input.studentNumber);
  const username = await uniqueUsername(env, studentNumber);
  const password = generatePassword(10);
  const hash = await hashPassword(password);
  const userId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, username, password_hash, role, full_name, status, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, 'STUDENT', ?, 'ACTIVE', 1, ?, ?)`,
    ).bind(userId, username, hash, input.fullName, now, now),
    env.DB.prepare(
      `INSERT INTO students (id, user_id, student_number, full_name, class_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(studentId, userId, studentNumber, input.fullName, input.className, now, now),
  ]);
  return { studentId, userId, username, password };
}
