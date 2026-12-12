import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "crypto";

/**
 * "Sign in with Google" for the site's own account system (OAuth 2.0
 * authorization-code flow with PKCE + OpenID Connect). No third-party
 * dependency: the ID token comes straight from Google's token endpoint over
 * TLS, so per Google's OIDC docs its claims can be trusted without verifying
 * the signature; we still check issuer, audience, expiry and nonce.
 *
 * Env:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  — Google Cloud OAuth "Web application" client
 *   APP_URL (optional)                      — public origin, e.g. https://secundarian.co.za
 *                                             (falls back to the request origin)
 * Authorized redirect URI to register in Google Cloud: {APP_URL}/api/auth/google/callback
 */

export const GOOGLE_STATE_COOKIE = "secundarian_google_oauth";
export const GOOGLE_STATE_TTL_S = 60 * 10; // 10 minutes

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

/** Marker stored in password_hash for Google-only accounts. Never verifies. */
export function unusablePasswordMarker(): string {
  return `google$${randomBytes(16).toString("base64url")}`;
}

export function isGoogleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function appOrigin(requestUrl: string): string {
  const fromEnv = process.env.APP_URL?.replace(/\/$/, "");
  return fromEnv || new URL(requestUrl).origin;
}

export function redirectUri(origin: string): string {
  return `${origin}/api/auth/google/callback`;
}

/** Only allow same-site relative paths as the post-login destination. */
export function safeNextPath(raw: string | null | undefined, fallback = "/account"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}

export type GoogleOAuthState = {
  state: string;
  verifier: string;
  nonce: string;
  next: string;
};

export function newOAuthState(next: string): GoogleOAuthState {
  return {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    nonce: randomBytes(24).toString("base64url"),
    next,
  };
}

export function buildAuthUrl(origin: string, s: GoogleOAuthState): string {
  const challenge = createHash("sha256").update(s.verifier).digest("base64url");
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state: s.state,
    nonce: s.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export function statesMatch(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export type GoogleIdentity = {
  sub: string;
  email: string;
  name: string | null;
};

/** Exchange the authorization code and return the verified identity, or null. */
export async function exchangeCode(
  origin: string,
  code: string,
  s: GoogleOAuthState,
): Promise<GoogleIdentity | null> {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: s.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { id_token?: string };
  if (!json.id_token) return null;

  const parts = json.id_token.split(".");
  if (parts.length !== 3) return null;
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.has(String(claims.iss))) return null;
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID) return null;
  if (typeof claims.exp !== "number" || claims.exp < now) return null;
  if (claims.nonce !== s.nonce) return null;
  if (claims.email_verified !== true) return null;
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") return null;

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: typeof claims.name === "string" ? claims.name : null,
  };
}
