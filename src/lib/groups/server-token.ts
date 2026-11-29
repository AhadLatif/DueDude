import { randomBytes } from "node:crypto";

// Generates a 22-character URL-safe invite token backed by 128 bits of Node CSPRNG entropy.
// Kept in its own server-only file so client components importing `invite-token.ts` don't pull in `node:crypto`.
export function generateInviteToken(): string {
  return randomBytes(16).toString("base64url");
}

