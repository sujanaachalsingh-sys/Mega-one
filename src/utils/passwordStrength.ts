export interface PasswordStrengthResult {
  score: number; // 0-5
  label: 'Too Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  valid: boolean;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
    special: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const valid = score === 5;

  let label: PasswordStrengthResult['label'] = 'Too Weak';
  if (score === 5 && password.length >= 12) label = 'Very Strong';
  else if (score === 5) label = 'Strong';
  else if (score >= 3) label = 'Fair';
  else if (score >= 1) label = 'Weak';

  return { score, label, valid, checks };
}
