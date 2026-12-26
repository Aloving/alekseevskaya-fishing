/**
 * Fail-fast validation of the environment for NODE_ENV=production.
 * Pure function over an env map so it can be unit tested without touching process.env.
 */
export interface ProductionConfigReport {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

type Env = Readonly<Record<string, string | undefined>>;

const MIN_ADMIN_TOKEN_LENGTH = 24;
const MIN_ADMIN_PASSWORD_LENGTH = 12;
const KNOWN_DEFAULT_DB_PASSWORDS = ['lemon_dev_password', 'postgres', 'password', 'changeme'];

function dbPasswordOf(url: string): string | null {
  try {
    const pw = new URL(url).password;
    return pw ? decodeURIComponent(pw) : null;
  } catch {
    return null;
  }
}

export function validateProductionConfig(env: Env): ProductionConfigReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const adminToken = env['ADMIN_TOKEN']?.trim() ?? '';
  if (adminToken.length < MIN_ADMIN_TOKEN_LENGTH) {
    errors.push(`ADMIN_TOKEN is required in production and must be at least ${MIN_ADMIN_TOKEN_LENGTH} characters.`);
  }

  const cors = (env['CORS_ORIGIN'] ?? '').trim();
  if (cors === '*') {
    errors.push('CORS_ORIGIN must not be "*" in production (use your site origin, a comma list, or "none").');
  } else if (!cors) {
    errors.push('CORS_ORIGIN must be set in production (use your site origin, a comma list, or "none" for same-origin).');
  }

  const dbUrl = env['DATABASE_URL']?.trim() ?? '';
  if (!dbUrl) {
    errors.push('DATABASE_URL is required.');
  } else {
    const pw = dbPasswordOf(dbUrl);
    if (pw && KNOWN_DEFAULT_DB_PASSWORDS.includes(pw.toLowerCase())) {
      errors.push('DATABASE_URL uses a well-known default password; set a strong POSTGRES_PASSWORD.');
    }
  }

  const adminUser = env['ADMIN_USERNAME']?.trim() ?? '';
  const adminPass = env['ADMIN_PASSWORD'] ?? '';
  if (adminUser && adminPass.length < MIN_ADMIN_PASSWORD_LENGTH) {
    errors.push(`ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters when ADMIN_USERNAME is set.`);
  }
  if (adminUser && !adminPass) {
    errors.push('ADMIN_USERNAME is set without ADMIN_PASSWORD.');
  }

  const adminPath = (env['ADMIN_PATH'] ?? '/admin').trim();
  if (adminPath === '/admin' || adminPath === '') {
    warnings.push('ADMIN_PATH is the default "/admin"; consider a secret path or "disabled".');
  }
  if (!env['TRUST_PROXY']) {
    warnings.push('TRUST_PROXY is not set; behind a reverse proxy set TRUST_PROXY=1 so rate limits see real client IPs.');
  }

  return { errors, warnings };
}

/** Throws with a readable multi-line message when the production config is unsafe. */
export function assertProductionConfig(env: Env, log: (line: string) => void = console.warn): void {
  const { errors, warnings } = validateProductionConfig(env);
  for (const w of warnings) log(`[alekseevskaya-server] config warning: ${w}`);
  if (errors.length > 0) {
    throw new Error(`Refusing to start with unsafe production configuration:\n - ${errors.join('\n - ')}`);
  }
}
