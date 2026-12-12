import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { carts, users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";
import { CART_COOKIE } from "@/lib/cart";
import {
  GOOGLE_STATE_COOKIE,
  appOrigin,
  exchangeCode,
  isGoogleConfigured,
  statesMatch,
  unusablePasswordMarker,
  type GoogleOAuthState,
} from "@/lib/auth/google";

function fail(reason: string): never {
  redirect(`/account/login?error=${encodeURIComponent(reason)}`);
}

/**
 * Google redirects here. One account per email:
 *  - known Google id            → sign in
 *  - existing customer by email → link Google to it, sign in
 *  - staff/admin by email       → refused (staff keep password sign-in at /admin/login)
 *  - new email                  → create a customer account
 */
export async function GET(req: NextRequest) {
  if (!isGoogleConfigured()) fail("google_unavailable");

  const jar = await cookies();
  const raw = jar.get(GOOGLE_STATE_COOKIE)?.value;
  jar.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/auth/google" });

  let s: GoogleOAuthState | null = null;
  try {
    s = raw ? (JSON.parse(raw) as GoogleOAuthState) : null;
  } catch {
    s = null;
  }

  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  if (params.get("error")) fail("google_cancelled");
  if (!s || !code || !state || !statesMatch(state, s.state)) fail("google_failed");

  const identity = await exchangeCode(appOrigin(req.url), code, s);
  if (!identity) fail("google_failed");

  // 1) Already linked.
  let user = (
    await db.select().from(users).where(eq(users.googleSub, identity.sub)).limit(1)
  )[0];

  // 2) Same (Google-verified) email → link, customers only.
  if (!user) {
    const byEmail = (
      await db.select().from(users).where(eq(users.email, identity.email)).limit(1)
    )[0];
    if (byEmail) {
      if (byEmail.role !== "customer") fail("google_staff");
      if (byEmail.googleSub && byEmail.googleSub !== identity.sub) fail("google_failed");
      await db
        .update(users)
        .set({ googleSub: identity.sub, updatedAt: new Date() })
        .where(eq(users.id, byEmail.id));
      user = { ...byEmail, googleSub: identity.sub };
    }
  }

  // 3) New shopper.
  if (!user) {
    const inserted = await db
      .insert(users)
      .values({
        email: identity.email,
        name: identity.name,
        googleSub: identity.sub,
        passwordHash: unusablePasswordMarker(),
        role: "customer",
      })
      .returning();
    user = inserted[0];
  }

  if (!user.isActive) fail("google_inactive");

  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await createSession(user.id, {
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: req.headers.get("user-agent"),
  });

  // Attach the anonymous bag to this shopper.
  const cartToken = jar.get(CART_COOKIE)?.value;
  if (cartToken) {
    await db
      .update(carts)
      .set({ userId: user.id, updatedAt: new Date() })
      .where(and(eq(carts.token, cartToken), isNull(carts.userId)));
  }

  redirect(s.next);
}
