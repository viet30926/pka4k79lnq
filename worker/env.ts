import type { Role } from '../shared/constants';

export interface Env {
  DB: D1Database;
  UPLOADS: R2Bucket;
  ASSETS?: Fetcher;
  /** Secret used once to create the first administrator. */
  SETUP_TOKEN?: string;
  BUSINESS_TIMEZONE?: string;
  /** Optional PBKDF2 cost (10000–100000, default 100000). Lower only if the Workers plan CPU limit is hit. */
  PBKDF2_ITERATIONS?: string;
}

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
  /** Sandbox account created from the admin system-test page. */
  isDemo: boolean;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    user: SessionUser;
    sessionId: string;
    csrfToken: string;
  };
}
