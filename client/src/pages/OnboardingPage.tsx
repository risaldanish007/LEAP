import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  DOMAINS,
  profileCreateSchema,
  type DomainId,
  type Profile,
} from "@leap/shared";
import { DomainPicker } from "../components/DomainPicker.js";
import { useAuth } from "../auth/AuthContext.js";
import { apiRequestWithStatus } from "../lib/api.js";
import "./OnboardingPage.css";

export function OnboardingPage({
  onCreated,
}: {
  onCreated: (userId: string) => void;
}) {
  const { session, setProfile } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [domain, setDomain] = useState<DomainId>(DOMAINS[0].id);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = profileCreateSchema.safeParse({ username, domain });
    if (!parsed.success) {
      setMessage(
        parsed.error.issues[0]?.message ?? "Check your profile details.",
      );
      return;
    }
    if (!session) return;

    setBusy(true);
    setMessage("");
    try {
      const { data: profile, status } = await apiRequestWithStatus<Profile>(
        "/profile",
        session.access_token,
        { method: "POST", body: JSON.stringify(parsed.data) },
      );
      if (!profile) throw new Error("Could not create your profile.");
      setProfile(profile);
      // The same endpoint returns 200 when another tab already set up the profile.
      if (status === 201 && profile.id === session.user.id)
        onCreated(profile.id);
      navigate("/", { replace: true });
    } catch (cause) {
      setMessage(
        cause instanceof Error
          ? cause.message
          : "Could not create your profile.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="onboarding-page">
      <form
        className="onboarding-form"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <header className="text-center">
          <span className="auth-wordmark">LEAP</span>
          <h1>Create your profile</h1>
        </header>

        <div className="auth-field">
          <div className="onboarding-label">
            <label htmlFor="username">Username</label>
            <span id="username-hint">3–16 letters, numbers or underscores</span>
          </div>
          <input
            id="username"
            aria-describedby="username-hint"
            autoComplete="username"
            className="auth-input"
            maxLength={16}
            minLength={3}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Enter your username"
            required
            value={username}
          />
        </div>

        <fieldset className="onboarding-domains">
          <legend>Choose a domain</legend>
          <DomainPicker value={domain} onChange={setDomain} />
        </fieldset>

        {message && (
          <p role="alert" className="auth-message">
            {message}
          </p>
        )}
        <button
          className="auth-submit gap-2 uppercase"
          aria-busy={busy}
          disabled={busy}
          type="submit"
        >
          {busy ? "Saving profile..." : "Continue"}
          {!busy && <ArrowRight aria-hidden="true" size={16} />}
        </button>
      </form>
    </main>
  );
}
