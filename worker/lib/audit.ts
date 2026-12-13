import type { Env } from '../env';
import { nowIso } from './http';

export function auditStatement(
  env: Env,
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
): D1PreparedStatement {
  return env.DB.prepare(
    'INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), actorUserId, action, entityType, entityId, JSON.stringify(details), nowIso());
}

export async function audit(
  env: Env,
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  await auditStatement(env, actorUserId, action, entityType, entityId, details).run();
}
