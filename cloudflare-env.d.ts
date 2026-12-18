/** Generated shape for OpenNext `getCloudflareContext().env`. */
interface CloudflareEnv {
  HIDDEN_KIT: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  /** Worker Hyperdrive binding (config `pitchkit`). */
  HYPERDRIVE?: {
    connectionString: string;
  };
  HYPERDRIVE_PREVIEW?: {
    connectionString: string;
  };
  /** Workers Rate Limiting binding for GET /api/places/* (wrangler.jsonc `ratelimits`). */
  PLACES_RATE_LIMIT?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
  IG_APP_ID?: string;
  IG_APP_SECRET?: string;
  TOKEN_KEY?: string;
  IG_USER_TOKEN?: string;
  GRAPH_API_VERSION?: string;
  IG_REDIRECT_URI?: string;
  /** QA test login (`lib/qa-login.ts`): one address + its fixed 6-digit code. Unset = off. */
  QA_LOGIN_EMAIL?: string;
  QA_LOGIN_CODE?: string;
}
