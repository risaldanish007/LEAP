import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <Link className="auth-wordmark" to="/">
          LEAP
        </Link>
        {children}
      </section>
    </main>
  );
}
