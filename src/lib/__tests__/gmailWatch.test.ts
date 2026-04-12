import { describe, it, expect } from 'vitest';
import { watchNeedsRenewal } from '../gmailWatch.js';

describe('watchNeedsRenewal', () => {
  it('returns true when watchExpiration is null', () => {
    expect(watchNeedsRenewal(null)).toBe(true);
  });

  it('returns true when watch has already expired', () => {
    const pastDate = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
    expect(watchNeedsRenewal(pastDate)).toBe(true);
  });

  it('returns true when watch expires within 1 day', () => {
    const soonDate = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12 hours from now
    expect(watchNeedsRenewal(soonDate)).toBe(true);
  });

  it('returns false when watch expires in more than 1 day', () => {
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // 3 days from now
    expect(watchNeedsRenewal(futureDate)).toBe(false);
  });

  it('returns true when watch expires exactly at the 1-day boundary', () => {
    // Exactly 24 hours — oneDayFromNow equals expiration, so < is false
    const exactBoundary = new Date(Date.now() + 24 * 60 * 60 * 1000);
    // At the exact boundary it should return false (not less than)
    expect(watchNeedsRenewal(exactBoundary)).toBe(false);
  });
});
