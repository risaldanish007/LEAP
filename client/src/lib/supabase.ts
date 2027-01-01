import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in client/.env.",
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// verifyOtp creates a session. Keep it out of the app's storage and auth listeners.
export function createRecoveryAuth() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storageKey: "leap-recovery",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }).auth;
}
