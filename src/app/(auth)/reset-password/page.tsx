import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { requireAuthOrRedirect } from "@/lib/auth";

export default async function ResetPasswordPage() {
  const user = await requireAuthOrRedirect("/reset-password");

  return <ResetPasswordForm userEmail={user.email} />;
}

