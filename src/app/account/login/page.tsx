import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import AuthCard from "../AuthCard";
import GoogleSignIn from "../GoogleSignIn";
import { CustomerLoginForm } from "../AccountForms";

export const metadata: Metadata = { title: "Sign In — Secundarian" };
export const dynamic = "force-dynamic";

export default async function CustomerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  if (await getSession()) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/account");
  return (
    <AuthCard title="Sign In" subtitle="Welcome back to Secundarian.">
      <GoogleSignIn error={error} next={next} />
      <CustomerLoginForm />
    </AuthCard>
  );
}
