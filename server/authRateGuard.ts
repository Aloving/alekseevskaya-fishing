/**
 * Brute-force protection for registration and login:
 *  - registrations per IP,
 *  - login attempts per IP,
 *  - failed logins per username (so a botnet cannot hammer a single account).
 */
import { RateLimiter, type RateLimitRule, type RateLimitStatus } from './rateLimiter';

export interface AuthRateLimits {
  readonly registerPerIp: RateLimitRule;
  readonly loginPerIp: RateLimitRule;
  readonly loginFailuresPerUser: RateLimitRule;
}

const MINUTE = 60_000;

export const DEFAULT_AUTH_RATE_LIMITS: AuthRateLimits = {
  registerPerIp: { max: 10, windowMs: 60 * MINUTE },
  loginPerIp: { max: 30, windowMs: 15 * MINUTE },
  loginFailuresPerUser: { max: 8, windowMs: 15 * MINUTE },
};

const ALLOWED: RateLimitStatus = { allowed: true, retryAfterSec: 0 };

export class AuthRateGuard {
  private readonly register: RateLimiter;
  private readonly loginIp: RateLimiter;
  private readonly loginUser: RateLimiter;

  constructor(
    limits: AuthRateLimits = DEFAULT_AUTH_RATE_LIMITS,
    now: () => number = Date.now,
    private readonly enabled = true,
  ) {
    this.register = new RateLimiter(limits.registerPerIp, now);
    this.loginIp = new RateLimiter(limits.loginPerIp, now);
    this.loginUser = new RateLimiter(limits.loginFailuresPerUser, now);
  }

  checkRegister(ip: string): RateLimitStatus {
    return this.enabled ? this.register.hit(ip) : ALLOWED;
  }

  /** Counts the attempt for the IP and rejects when the IP or the target account is locked. */
  checkLogin(ip: string, usernameLower: string): RateLimitStatus {
    if (!this.enabled) return ALLOWED;
    const ipStatus = this.loginIp.hit(ip);
    if (!ipStatus.allowed) return ipStatus;
    return this.loginUser.peek(usernameLower);
  }

  recordLoginFailure(usernameLower: string): void {
    if (this.enabled) this.loginUser.hit(usernameLower);
  }

  recordLoginSuccess(usernameLower: string): void {
    if (this.enabled) this.loginUser.reset(usernameLower);
  }
}

/** Disabled guard used by isolated test boxes that script many logins from one address. */
export function createDisabledAuthRateGuard(): AuthRateGuard {
  return new AuthRateGuard(DEFAULT_AUTH_RATE_LIMITS, Date.now, false);
}
