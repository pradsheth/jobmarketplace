// Google sign-in (OAuth 2.0 authorization code flow with PKCE), no dependencies.
// https://developers.google.com/identity/protocols/oauth2/web-server
import { createHash, randomBytes } from 'node:crypto';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function pkcePair() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function authorizationUrl({ clientId, redirectUri, state, challenge, nonce }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account'
  });
  return `${AUTH_URL}?${params}`;
}

// Exchange the code for tokens and return the verified Google identity.
// The ID token comes straight from Google's token endpoint over TLS, so per Google's
// guidance its claims are checked (issuer, audience, expiry, nonce) without fetching keys.
export async function exchangeCode({ code, verifier, clientId, clientSecret, redirectUri, nonce, fetchImpl = fetch }) {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, code_verifier: verifier, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' })
  });
  if (!response.ok) throw new Error(`Google token exchange failed (${response.status})`);
  const { id_token: idToken } = await response.json();
  return checkIdToken(idToken, { clientId, nonce });
}

export function checkIdToken(idToken, { clientId, nonce, now = Date.now() }) {
  const payload = String(idToken || '').split('.')[1];
  if (!payload) throw new Error('Google returned no ID token');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)) throw new Error('Unexpected ID token issuer');
  if (claims.aud !== clientId) throw new Error('ID token is for another app');
  if (!claims.exp || claims.exp * 1000 < now) throw new Error('ID token expired');
  if (claims.nonce !== nonce) throw new Error('ID token nonce mismatch');
  if (!claims.sub || !claims.email) throw new Error('ID token is missing the account or email');
  if (claims.email_verified !== true) throw new Error('Google email is not verified');
  return { sub: claims.sub, email: claims.email.toLowerCase(), name: claims.name || '' };
}
