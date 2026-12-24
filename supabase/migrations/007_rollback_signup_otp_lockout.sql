-- Migration 005 is already applied. Remove only its private OTP tracking
-- objects; leave auth.users, profiles, migration 004 objects, and all other
-- application data untouched.
drop function if exists public.clear_signup_otp_attempts(text);
drop function if exists public.reset_signup_otp_failures(text);
drop function if exists public.release_signup_otp_resend(text);
drop function if exists public.claim_signup_otp_resend(text);
drop function if exists public.release_signup_otp_attempt(text);
drop function if exists public.claim_signup_otp_attempt(text);
drop table if exists public.signup_otp_attempts;
