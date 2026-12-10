// Input validation for sign-up, sign-in and role-specific profiles.
export const ROLES = ['employer', 'worker'];

// Profile fields per role: [key, label, maxLength, required]
export const PROFILE_FIELDS = {
  employer: [
    ['businessName', 'Business name', 120, true],
    ['contactName', 'Contact name', 100, true],
    ['phone', 'Phone', 40, false],
    ['location', 'Business location', 160, true],
    ['industry', 'Industry', 80, false],
    ['website', 'Website', 300, false]
  ],
  worker: [
    ['fullName', 'Full name', 100, true],
    ['phone', 'Phone', 40, false],
    ['location', 'City, state or ZIP', 160, true],
    ['availability', 'Availability', 160, false],
    ['experience', 'Experience', 1000, false]
  ]
};

const text = value => typeof value === 'string' ? value.trim() : '';

export function validateRole(role) {
  return ROLES.includes(role) ? null : 'Choose whether you are hiring or looking for work.';
}

export function validateProfile(role, input = {}) {
  const fields = PROFILE_FIELDS[role];
  if (!fields) return { error: validateRole(role) };
  const profile = {};
  for (const [key, label, max, required] of fields) {
    const value = text(input[key]);
    if (required && !value) return { error: `${label} is required.` };
    if (value.length > max) return { error: `${label} must be ${max} characters or fewer.` };
    profile[key] = value;
  }
  if (profile.website) {
    try {
      const url = new URL(profile.website);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
      profile.website = url.href;
    } catch { return { error: 'Website must be an http or https address.' }; }
  }
  return { profile };
}

export function normalizeEmail(value) {
  return text(value).toLowerCase();
}

export function normalizeUsername(value) {
  return text(value).toLowerCase();
}

export function validateCredentials({ username, email, password }) {
  const name = normalizeUsername(username);
  if (!/^[a-z0-9_.-]{3,30}$/.test(name)) return 'Username must be 3 to 30 letters, numbers, dots, dashes or underscores.';
  const mail = normalizeEmail(email);
  if (mail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return 'Enter a valid email address.';
  if (typeof password !== 'string' || password.length < 10) return 'Password must be at least 10 characters.';
  if (password.length > 200) return 'Password must be 200 characters or fewer.';
  if (password.toLowerCase().includes(name)) return 'Password must not contain your username.';
  return null;
}
