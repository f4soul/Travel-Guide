/**
 * Security and access control utilities for Nomadic
 */

// Generate a cryptographically secure random trip/library code
export const generateSecureCode = (length = 6): string => {
  // Base32 character set excluding confusing characters (0/O, 1/I/L)
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const array = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
  } else {
    for (let i = 0; i < length; i++) {
      array[i] = Math.floor(Math.random() * characters.length);
    }
  }
  return Array.from(array, (num) => characters[num % characters.length]).join('');
};

/**
 * Hash a trip PIN salted with tripCode to prevent rainbow-table attacks
 */
export const hashTripPin = async (pin: string, tripCode: string): Promise<string> => {
  const enc = new TextEncoder();
  const normalized = `${pin.trim()}:${tripCode.trim().toUpperCase()}`;
  const data = enc.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Verify trip PIN against stored hash
 */
export const verifyTripPin = async (
  inputPin: string,
  tripCode: string,
  storedHash: string
): Promise<boolean> => {
  if (!storedHash) return true;
  const computed = await hashTripPin(inputPin, tripCode);
  return computed === storedHash;
};

/**
 * Local unlock token check
 */
export const isTripUnlocked = (tripCode: string): boolean => {
  if (!tripCode) return false;
  try {
    return localStorage.getItem(`nomadic_unlocked_${tripCode.toUpperCase()}`) === 'true';
  } catch {
    return false;
  }
};

/**
 * Mark a trip as unlocked locally on this device
 */
export const markTripUnlocked = (tripCode: string): void => {
  if (!tripCode) return;
  try {
    localStorage.setItem(`nomadic_unlocked_${tripCode.toUpperCase()}`, 'true');
  } catch {}
};

/**
 * Local rate-limiting helpers to thwart brute-force code guessing
 */
const RATE_LIMIT_PREFIX = 'nomadic_ratelimit_';

export const getRateLimitCooldown = (actionKey: string): number => {
  try {
    const raw = localStorage.getItem(`${RATE_LIMIT_PREFIX}${actionKey}`);
    if (!raw) return 0;
    const expiresAt = parseInt(raw, 10);
    const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    if (remaining === 0) {
      localStorage.removeItem(`${RATE_LIMIT_PREFIX}${actionKey}`);
    }
    return remaining;
  } catch {
    return 0;
  }
};

export const setRateLimitCooldown = (actionKey: string, seconds: number): void => {
  try {
    const expiresAt = Date.now() + seconds * 1000;
    localStorage.setItem(`${RATE_LIMIT_PREFIX}${actionKey}`, expiresAt.toString());
  } catch {}
};

export const clearRateLimit = (actionKey: string): void => {
  try {
    localStorage.removeItem(`${RATE_LIMIT_PREFIX}${actionKey}`);
    localStorage.removeItem(`${RATE_LIMIT_PREFIX}${actionKey}_failures`);
  } catch {}
};

export const recordFailedAttempt = (actionKey: string, maxFailures = 3, cooldownSeconds = 30): number => {
  try {
    const failKey = `${RATE_LIMIT_PREFIX}${actionKey}_failures`;
    const count = parseInt(localStorage.getItem(failKey) || '0', 10) + 1;
    localStorage.setItem(failKey, count.toString());
    
    if (count >= maxFailures) {
      setRateLimitCooldown(actionKey, cooldownSeconds);
      return cooldownSeconds;
    }
    return 0;
  } catch {
    return 0;
  }
};
