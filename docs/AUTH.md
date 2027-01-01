# AUTH.md

The source of truth for account registration and login in LEAP. If the code and this file disagree, the code is wrong, unless the owner changes this file.

**Traceability rule:** every case has an ID. Every ID must have at least one test (or a named manual check in section 8) whose name starts with that ID in square brackets, for example `[UV-02] wrong code shows the right message`. `npm run check:auth-spec` fails if an ID has neither.

## 1. The flow

1. **Register:** email, password, confirm password. Client calls `supabase.auth.signUp({ email, password })`.
2. **Verify:** Supabase emails a numeric code. The client verifies it with Supabase Auth using `verifyOtp({ email, token, type: "signup" })`. Supabase handles OTP validation and resend rate limits.
3. **Onboarding:** username and domain. Client calls `POST /api/profile`. The server creates the profile. Only then does the player reach Home.

Nothing is saved to LEAP's own tables until step 3. The auth account itself exists in Supabase from step 1, unverified, and cannot do anything in LEAP until it is verified and has a profile.

## 2. Decisions (do not invent alternatives)

| Topic            | Decision                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email provider   | Custom SMTP is required. The built-in Supabase sender allows 2 emails per hour and cannot be used                                                                                               |
| Code             | Numeric. Length is `OTP_LENGTH` in `shared/` (default 6) and must match the Supabase dashboard setting. The email contains the code only, never a link (link scanners can consume links)        |
| Code expiry      | 10 minutes (600 seconds)                                                                                                                                                                        |
| Resend           | The client calls Supabase Auth `resend({ type: "signup", email })`; Supabase applies its configured rate limits                                                                                 |
| Wrong codes      | Supabase validates submitted OTPs. LEAP displays Supabase's error and does not keep an attempt counter                                                                                          |
| Email            | Any valid email is accepted, lowercased and trimmed. Gmail is treated specially for uniqueness (see below)                                                                                      |
| Gmail uniqueness | For `gmail.com` and `googlemail.com`, dots and anything after `+` are ignored when checking whether an address is already registered. Enforced by the server when the profile is created        |
| Existing email   | Say clearly "This email already has an account" with links to log in. This reveals that an email exists. Accepted trade-off for a game, limited by rate limits                                  |
| Password         | 8 to 72 characters, at least one letter and one number, must not contain the email name part, not on a small list of very common passwords. Never trimmed, never stored anywhere in the browser |
| Pending state    | Only the email may be kept in `sessionStorage` so a refresh keeps the user on the code screen. Never the password                                                                               |
| Username         | Existing rules, plus case-insensitive uniqueness and a reserved-name list                                                                                                                       |
| Unverified login | Logging in with the right password but an unverified email sends a new code and moves to the code screen                                                                                        |
| Forgot password  | Guests use `/forgot-password`. Only a successful recovery OTP opens the password form. Refreshing starts over. |

## 3. Setup done by the owner in the Supabase dashboard (not code)

1. Custom SMTP: Authentication, Emails, SMTP Settings (Brevo or Gmail SMTP with an app password).
2. Authentication, Sign In / Providers, Email: Confirm email ON, minimum password length 8, Email OTP expiration 600 seconds, Email OTP length matching `OTP_LENGTH`.
3. Email template "Confirm sign up": code only, using `{{ .Token }}`.
4. In Authentication → Emails → Reset password, set the subject to **Your LEAP password reset code** and paste [reset-password.html](../supabase/templates/reset-password.html) as the body. Keep the signup template separate. Use the existing Brevo SMTP sender. The template assumes six digits and 600 seconds as configured above.
5. Supabase enforces expiry and the resend interval. Both send and resend use `resetPasswordForEmail`. The app shows the same response for unknown accounts and throttled addresses. The recovery session lives in memory only and uses local sign-out after the update or on page navigation.

Test with a confirmed test account. Open Login → Forgot password, request a code, and verify that an incorrect code fails. Request another after the configured interval, enter it, and update the password. Confirm that Login rejects the previous password and accepts the replacement. Check a separate signup still receives the signup template.

## 4. Email edge cases

| ID    | Situation                                                                                                          | Required behavior                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| UE-01 | Spaces, capitals, or pasted junk around the email                                                                  | Trimmed and lowercased before use                                                |
| UE-02 | Invalid format, missing @ or domain, longer than 254 characters, spaces inside                                     | Inline message, nothing is sent                                                  |
| UE-03 | Non-ASCII characters in the address                                                                                | Rejected with a clear message                                                    |
| UE-04 | Common domain typos (`gmial.com`, `gmail.con`, `gamil.com`, `gmail.co`, `hotmial.com`, `yahooo.com`, `outlok.com`) | "Did you mean ...?" with a one-click fix. The user may ignore it                 |
| UE-05 | `user+tag@gmail.com`, `u.s.e.r@gmail.com`, `@googlemail.com`                                                       | Treated as the same Gmail account as `user@gmail.com` for uniqueness             |
| UE-06 | Email is registered already (confirmed)                                                                            | "This email already has an account. Log in or reset your password." No code step |
| UE-07 | Email is registered but unverified (abandoned earlier)                                                             | Treated as new: a fresh code is sent and the flow continues                      |
| UE-08 | User wants to change the email on the code screen                                                                  | "Wrong email?" goes back with the email prefilled. The password must be retyped  |

## 5. Password edge cases

| ID    | Situation                                                           | Required behavior                                                                                |
| ----- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| UP-01 | Shorter than 8, longer than 72, no letter, or no number             | Inline message listing the unmet rule. Nothing is sent                                           |
| UP-02 | Password contains the email name part, or is a very common password | Rejected with a clear message                                                                    |
| UP-03 | Confirm password does not match                                     | Inline message                                                                                   |
| UP-04 | Leading or trailing spaces                                          | Kept exactly as typed. A warning is shown                                                        |
| UP-05 | Show/hide toggle and password manager support                       | Toggle works. Fields use `autocomplete="new-password"` (register) and `current-password` (login) |
| UP-06 | Password anywhere in storage, URLs, logs, or error reports          | Never                                                                                            |
| UP-07 | Server-side weak password error                                     | Mapped to the same friendly rule message                                                         |

## 6. Sending the code

| ID    | Situation                                                | Required behavior                                                                                      |
| ----- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| US-01 | New email and valid password                             | Code sent. Screen moves to the code step showing the masked email (`d****@gmail.com`)                  |
| US-02 | Double click or double Enter                             | One request only. Button shows pending and is disabled                                                 |
| US-03 | Resend                                                   | Calls Supabase `resend({ type: "signup", email })`. Supabase applies its rate limits                   |
| US-05 | Supabase email rate limit (`over_email_send_rate_limit`) | "Too many emails right now. Try again in a few minutes." Never the raw error                           |
| US-06 | Email could not be sent (SMTP error)                     | "We could not send the email. Check the address and try again." User stays on the form with input kept |
| US-07 | Network error or offline                                 | Retry message. Input kept. No state is lost                                                            |
| US-08 | Any other unknown error                                  | Generic friendly message. The raw error is logged for the developer only, with no password or code     |
| US-09 | Slow email delivery                                      | Code screen tells the user to check spam and offers resend                                             |

## 7. Verifying the code

| ID    | Situation                                                                | Required behavior                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UV-01 | Code input                                                               | Numeric only, `inputmode="numeric"`, `autocomplete="one-time-code"`, exactly `OTP_LENGTH` digits. Pasted spaces or dashes are stripped. Submits automatically when complete |
| UV-02 | Wrong code                                                               | Supabase rejects the code and LEAP shows a clear error                                                                                                                      |
| UV-03 | Repeated incorrect codes                                                 | Supabase remains responsible for validating codes; LEAP has no custom attempt counter                                                                                       |
| UV-04 | Expired code                                                             | "This code has expired. Send a new one."                                                                                                                                    |
| UV-05 | Old code after a resend                                                  | Supabase rejects the old code and LEAP shows the code error                                                                                                                 |
| UV-06 | Correct code                                                             | Session created, pending state cleared, user goes to Onboarding                                                                                                             |
| UV-07 | Verify request fails because of the network                              | Retry message. The user can submit the code again                                                                                                                           |
| UV-08 | Refresh on the code screen                                               | Stays on the code screen (email restored from `sessionStorage`)                                                                                                             |
| UV-09 | Verified on another device or tab already                                | Message "If you already verified, log in" with a link                                                                                                                       |
| UV-10 | Browser back from the code screen                                        | Returns to the register form with the email prefilled, and no code is sent again                                                                                            |
| UV-11 | Login with correct password but unverified email (`email_not_confirmed`) | Message "Your email is not verified yet", a new code is sent, user goes to the code screen                                                                                  |
| UV-12 | Verify rate limit from Supabase (`over_request_rate_limit`)              | "Too many requests right now. Wait a few minutes and try again."                                                                                                            |

## 8. Profile creation (the database save)

| ID    | Situation                                                                                                                        | Required behavior                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| UO-01 | Not signed in, or email not verified                                                                                             | Server returns 401 or 403 (`EMAIL_NOT_VERIFIED`). No profile                                                       |
| UO-02 | Valid username and domain                                                                                                        | Profile and the private email record are created in one transaction                                                |
| UO-03 | Username taken (case-insensitive: `Danish` equals `danish`)                                                                      | "That username is taken." The unique index is the final arbiter even in a race                                     |
| UO-04 | Reserved username (`admin`, `administrator`, `support`, `leap`, `moderator`, `system`, `root`, `null`, `undefined`, and similar) | Rejected                                                                                                           |
| UO-05 | Obvious profanity                                                                                                                | Rejected with a neutral message                                                                                    |
| UO-06 | Domain missing or not one of the 9                                                                                               | Rejected                                                                                                           |
| UO-07 | Double submit, or two tabs                                                                                                       | Idempotent: the second call returns the existing profile and does not error                                        |
| UO-08 | Gmail alias of an address that already has a profile                                                                             | `EMAIL_ALREADY_REGISTERED`: "This Gmail address is already used by another account." No profile. User can sign out |
| UO-09 | Verified user who never finished onboarding                                                                                      | Every later login goes to Onboarding until the profile exists                                                      |
| UO-10 | Username with spaces, symbols, or wrong length                                                                                   | Existing username rules, with inline messages                                                                      |
| UO-11 | Database failure                                                                                                                 | Friendly message. Nothing half-created (profile and email record are both created or neither)                      |

## 9. Account and security

| ID    | Situation                                                          | Required behavior                                                                                                     |
| ----- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| UA-01 | Abandoned unverified signups                                       | They accumulate in Supabase. A documented cleanup SQL deletes unverified accounts older than 7 days. Run by the owner |
| UA-02 | Accounts created before this change                                | Keep working. No re-verification                                                                                      |
| UA-03 | Sign out                                                           | Clears pending registration state                                                                                     |
| UA-04 | Login with a wrong password or unknown email                       | The same message for both: "Invalid email or password"                                                                |
| UA-05 | Private email records                                              | Stored in a table with RLS on and no client policies. Never exposed to other players, never in the leaderboard        |
| UA-06 | Client-side checks can be bypassed (the publishable key is public) | The server and database enforce username, domain, email-alias, and verified-email rules                               |
| UA-07 | Bot signups burn the email quota                                   | Documented risk. Add a CAPTCHA (Cloudflare Turnstile) before any public launch                                        |
| UA-08 | Secrets                                                            | No keys, codes, or passwords in logs, URLs, or committed files                                                        |

## 10. Manual checks

- [US-06] Confirm the configured SMTP failure message and retained form input.
- [US-09] Confirm the code screen offers resend and advises checking spam.
- [UA-01] Confirm the documented cleanup SQL targets only unverified accounts older than seven days.
- [UA-07] Review the documented signup quota risk before public launch.
