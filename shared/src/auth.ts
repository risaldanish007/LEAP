import { z } from "zod";

export const OTP_LENGTH = 6;
export const OTP_EXPIRY_SECONDS = 600;

const emailTypos: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gamil.com": "gmail.com",
  "gmail.co": "gmail.com",
  "hotmial.com": "hotmail.com",
  "yahooo.com": "yahoo.com",
  "outlok.com": "outlook.com",
};

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | null {
  const email = normalizeEmail(value);
  if (!/^[\x00-\x7f]+$/.test(email))
    return "Use an email address with standard English characters.";
  if (email.length > 254) return "Email must be 254 characters or fewer.";
  if (email.includes(" ")) return "Email cannot contain spaces.";
  if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email))
    return "Enter a valid email address.";
  return null;
}

export function suggestEmailDomain(
  value: string,
): { suggestion: string; fixValue: string } | null {
  const email = normalizeEmail(value);
  const at = email.lastIndexOf("@");
  if (at < 0) return null;
  const replacement = emailTypos[email.slice(at + 1) ?? ""];
  return replacement
    ? {
        suggestion: `${email.slice(0, at + 1)}${replacement}`,
        fixValue: `${email.slice(0, at + 1)}${replacement}`,
      }
    : null;
}

export function normalizeEmailForUniqueness(value: string): string {
  const email = normalizeEmail(value);
  const at = email.lastIndexOf("@");
  if (at < 0) return email;
  const name = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return email;
  const normalizedName = (name.split("+", 1)[0] ?? "").replaceAll(".", "");
  return `${normalizedName}@gmail.com`;
}

export function maskEmail(value: string): string {
  const email = normalizeEmail(value);
  const at = email.lastIndexOf("@");
  if (at < 0) return "***";
  const name = email.slice(0, at);
  return `${name.slice(0, 1)}${"*".repeat(Math.max(3, name.length - 1))}${email.slice(at)}`;
}

export function normalizeOtpCode(value: string): string {
  return value.replace(/[\s-]/g, "").replace(/\D/g, "").slice(0, OTP_LENGTH);
}

export function passwordConfirmationMatches(
  password: string,
  confirmation: string,
): boolean {
  return password === confirmation;
}

const commonPasswords = new Set(
  `123456 123456789 12345678 12345 1234567 1234567890 password password1 123123 111111 qwerty abc123 iloveyou admin letmein welcome monkey dragon sunshine princess football baseball shadow master ashley michael mustang password123 trustno1 654321 superman qazwsx 121212 000000 qazwsxedc 1q2w3e4r 1qaz2wsx zaq12wsx whatever freedom hello sunshine1 charlie donald password12 passw0rd pass1234 qaz123 test1234 testtest asdfghjkl qwerty123 1q2w3e4r5t 123qwe google login guest root user changeme secret abcdef abcdefg computer internet starwars whatever1 iloveyou1 pokemon jordan harley batman soccer letmein1 mustang1 access flower hottie loveme hunter killer george jessica daniel thomas michelle jennifer amanda summer winter spring autumn sunshine sunshine123 welcome1 welcome123 Password1 Password123 P@ssw0rd P@ssword1 pass word`
    .toLowerCase()
    .split(/\s+/),
);

export type PasswordRule = "length" | "letter" | "number" | "email" | "common";
export function validatePassword(
  password: string,
  email: string,
): PasswordRule[] {
  const failures: PasswordRule[] = [];
  if (password.length < 8 || password.length > 72) failures.push("length");
  if (!/[A-Za-z]/.test(password)) failures.push("letter");
  if (!/[0-9]/.test(password)) failures.push("number");
  const name = normalizeEmail(email).split("@", 1)[0] ?? "";
  if (name.length >= 4 && password.toLowerCase().includes(name))
    failures.push("email");
  if (commonPasswords.has(password.toLowerCase())) failures.push("common");
  return failures;
}

const reservedUsernames = new Set([
  "admin",
  "administrator",
  "support",
  "leap",
  "moderator",
  "system",
  "root",
  "null",
  "undefined",
  "owner",
  "staff",
  "help",
  "security",
  "api",
  "official",
]);
export const reservedUsernameSchema = z
  .string()
  .refine(
    (value) => !reservedUsernames.has(value.toLowerCase()),
    "That username is reserved.",
  );

export function usernamesEqual(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}
