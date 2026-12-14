import { Hono } from 'hono';
import type { AppEnv } from './env';
import { ApiError } from './lib/http';
import { originCheck, requireAuth, securityHeaders } from './middleware';
import { privateAuth, publicAuth } from './routes/auth';
import { admin } from './routes/admin';
import { periods } from './routes/periods';
import { requests } from './routes/requests';
import { students } from './routes/students';
import { subjects } from './routes/subjects';
import { auditLogs, users } from './routes/users';

export const app = new Hono<AppEnv>();

app.use('/api/*', securityHeaders, originCheck);

const api = new Hono<AppEnv>();
api.route('/', publicAuth);
api.route('/', privateAuth);

const protectedApi = new Hono<AppEnv>();
protectedApi.use('*', requireAuth);
protectedApi.route('/students', students);
protectedApi.route('/subjects', subjects);
protectedApi.route('/periods', periods);
protectedApi.route('/requests', requests);
protectedApi.route('/users', users);
protectedApi.route('/audit-logs', auditLogs);
protectedApi.route('/admin', admin);
api.route('/', protectedApi);

app.route('/api', api);

app.notFound((c) => c.json({ error: 'Không tìm thấy tài nguyên.', code: 'NOT_FOUND' }, 404));

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ error: err.message, code: err.code, fields: err.fields }, err.status);
  }
  // Never log request bodies, tokens or passwords — only the error type.
  console.error('Unhandled error:', err instanceof Error ? err.name : 'unknown');
  return c.json({ error: 'Đã có lỗi xảy ra. Vui lòng thử lại sau.', code: 'INTERNAL' }, 500);
});

export default app;
