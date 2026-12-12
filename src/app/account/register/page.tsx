import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import AuthCard from "../AuthCard";
import GoogleSignIn from "../GoogleSignIn";
import { CustomerRegisterForm } from "../AccountForms";

export const metadata: Metadata = { title: "Create Account — Secundarian" };
export const dynamic = "force-dynamic";

export default async function CustomerRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  if (await getSession()) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/account");
  return (
    <AuthCard title="Create Account" subtitle="Join the workshop — track orders and check out faster.">
      <GoogleSignIn error={error} next={next} />
      <CustomerRegisterForm />
    </AuthCard>
  );
}
