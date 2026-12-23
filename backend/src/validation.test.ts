import { describe, expect, it } from 'vitest';
import { isStrongPassword, isValidEmail, normalizeEmail } from './validation.js';

describe('authentication validation', () => {
  it('normalizes email addresses', () => {
    expect(normalizeEmail('  Customer@Example.com ')).toBe('customer@example.com');
  });

  it('accepts valid email addresses', () => {
    expect(isValidEmail('customer@example.com')).toBe(true);
    expect(isValidEmail('customer@')).toBe(false);
  });

  it('requires a strong password', () => {
    expect(isStrongPassword('StrongPassword123')).toBe(true);
    expect(isStrongPassword('weak')).toBe(false);
    expect(isStrongPassword('lowercaseonly123')).toBe(false);
  });
});
