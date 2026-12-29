// Shared by the sign-in form and the order-reviewer function. Supabase Auth
// still uses an email internally. A display name is never an account lookup.
const suffix = '@review.buy-products.local';
const legacyId = /^review-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const usernameHint = 'Use 2–32 letters (a–z), numbers, hyphens or underscores. Start with a letter or number.';

export function suggestUsername(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+/, '').slice(0, 32).replace(/-+$/, '');
}

export function reviewerEmail(username: string) {
  const id = username.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{1,31}$/.test(id) ? id + suffix : null;
}

export function loginEmail(value: string) {
  const id = value.trim();
  if (id.includes('@')) return id;
  if (legacyId.test(id)) return id.toLowerCase() + suffix;
  return reviewerEmail(id.replace(/\s+/g, '-'));
}

export function reviewerLoginId(email: string) {
  if (!email.toLowerCase().endsWith(suffix)) return email;
  const id = email.slice(0, -suffix.length);
  return loginEmail(id) === email.toLowerCase() ? id : email;
}
