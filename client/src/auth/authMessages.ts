export const LOGIN_FAILURE_MESSAGE = "Invalid email or password.";
export const VERIFIED_ON_ANOTHER_DEVICE_MESSAGE =
  "If you already verified, log in.";

export function getAuthDestination(
  session: boolean,
  emailVerified: boolean,
  hasProfile: boolean,
): "/login" | "/verify" | "/onboarding" | "/" {
  if (!session) return "/login";
  if (!emailVerified) return "/verify";
  if (!hasProfile) return "/onboarding";
  return "/";
}

export function authErrorLogDetails(error: unknown): {
  code: string;
  status: number | null;
  message: string;
} {
  const value =
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)
      : {};
  const message = typeof value.message === "string" ? value.message : "";
  return {
    code: typeof value.code === "string" ? value.code.slice(0, 80) : "unknown",
    status: typeof value.status === "number" ? value.status : null,
    message: message
      .replace(/\b\d{6,}\b/g, "[redacted]")
      .replace(
        /(password|passcode|otp|token|code)\s*[:=]\s*[^\s,;]+/gi,
        "$1=[redacted]",
      )
      .slice(0, 200),
  };
}

export function signupNeedsExistingAccountMessage(
  errorCode: string | undefined,
  identityCount: number | undefined,
): boolean {
  return errorCode === "user_already_exists" || identityCount === 0;
}

export function registrationEmailForBack(
  pendingEmail: string,
  navigationEmail: string | undefined,
): string {
  return navigationEmail ?? pendingEmail;
}

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (code === "over_email_send_rate_limit")
    return "Too many emails right now. Try again in a few minutes.";
  if (code === "over_request_rate_limit")
    return "Too many requests right now. Wait a few minutes and try again.";
  if (code === "otp_expired" || code === "otp_disabled")
    return "This code has expired. Send a new one.";
  if (code === "user_already_exists")
    return "This email already has an account. Log in or reset your password.";
  if (code === "email_not_confirmed") return "Your email is not verified yet.";
  if (code === "weak_password" || code === "validation_failed")
    return "Use a password with 8–72 characters, a letter, and a number; avoid common passwords and your email name.";
  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("offline")
  )
    return "Network error. Check your connection and try again.";
  if (message.includes("smtp") || message.includes("email"))
    return "We could not send the email. Check the address and try again.";
  return "Something went wrong. Please try again.";
}
