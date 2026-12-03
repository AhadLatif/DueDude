import { BrandLockup } from "@/components/ui";

/**
 * Shared Matte Black branding header for mobile/tablet auth routes
 * (`/login`, `/signup`, `/forgot-password`, `/reset-password`).
 * Desktop (`lg+`) uses the clean top-left lockup rendered by `SheetShell variant="auth-canvas"`.
 */
export function AuthBrandHeader() {
  return (
    <BrandLockup
      variant="hero"
      tagline="Shared group expenses"
      className="lg:hidden"
    />
  );
}
