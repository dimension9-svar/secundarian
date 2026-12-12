import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import {
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_TTL_S,
  appOrigin,
  buildAuthUrl,
  isGoogleConfigured,
  newOAuthState,
  safeNextPath,
} from "@/lib/auth/google";

/** Starts "Continue with Google": stores state/PKCE in a short-lived cookie and hands off to Google. */
export async function GET(req: NextRequest) {
  if (!isGoogleConfigured()) redirect("/account/login?error=google_unavailable");

  const next = safeNextPath(req.nextUrl.searchParams.get("next"));
  const origin = appOrigin(req.url);
  const s = newOAuthState(next);

  const jar = await cookies();
  jar.set(GOOGLE_STATE_COOKIE, JSON.stringify(s), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // must survive the top-level redirect back from Google
    path: "/api/auth/google",
    maxAge: GOOGLE_STATE_TTL_S,
  });

  redirect(buildAuthUrl(origin, s));
}
