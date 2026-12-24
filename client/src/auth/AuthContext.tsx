import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import type { Profile } from "@leap/shared";
import { getMyProfile } from "../lib/api.js";
import { supabase } from "../lib/supabase.js";

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  emailVerified: boolean;
  error: string | null;
  setProfile: (profile: Profile) => void;
  refreshProfile: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncSession = useCallback(async (nextSession: Session | null) => {
    setSession(nextSession);
    setError(null);
    if (!nextSession) {
      setProfile(null);
      setEmailVerified(false);
      if (typeof window !== "undefined")
        window.sessionStorage.removeItem("leap.registration.email");
      setLoading(false);
      return;
    }

    setLoading(true);
    setEmailVerified(Boolean(nextSession.user.email_confirmed_at));
    try {
      setProfile(await getMyProfile(nextSession.access_token));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load your profile.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await syncSession(data.session);
  }, [syncSession]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) void syncSession(data.session);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) void syncSession(nextSession);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [syncSession]);

  const refreshProfile = useCallback(async () => {
    if (!session) return;
    setProfile(await getMyProfile(session.access_token));
  }, [session]);

  const value = useMemo(
    () => ({
      session,
      profile,
      loading,
      error,
      emailVerified,
      setProfile,
      refreshProfile,
      refreshSession,
    }),
    [
      session,
      profile,
      loading,
      error,
      emailVerified,
      refreshProfile,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
