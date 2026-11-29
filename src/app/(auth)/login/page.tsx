import { AuthScreen } from "@/components/auth/AuthScreen";
import { safeNextPath } from "@/lib/auth/safe-next";

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
    error?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const safeNext = safeNextPath(params.next);
  const initialError =
    params.error === "auth_callback_failed"
      ? "That confirmation link is invalid or has expired. Please log in or sign up again."
      : undefined;

  return (
    <AuthScreen
      mode="login"
      safeNext={safeNext}
      initialError={initialError}
    />
  );
}

