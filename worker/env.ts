import type { Role } from '../shared/constants';

export interface Env {
  DB: D1Database;
  UPLOADS: R2Bucket;
  ASSETS?: Fetcher;
  /** Secret used once to create the first administrator. */
  SETUP_TOKEN?: string;
  BUSINESS_TIMEZONE?: string;
}

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    user: SessionUser;
    sessionId: string;
    csrfToken: string;
  };
}
