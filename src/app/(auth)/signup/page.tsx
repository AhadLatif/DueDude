import { AuthScreen } from "@/components/auth/AuthScreen";
import { safeNextPath } from "@/lib/auth/safe-next";

interface SignupPageProps {
  searchParams: Promise<{
    next?: string;
  }>;
}

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const safeNext = safeNextPath(params.next);

  return <AuthScreen mode="signup" safeNext={safeNext} />;
}

