import { Link, Outlet } from "react-router-dom";
import { supabase } from "../lib/supabase.js";

export function AppLayout() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-slate-950/60 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3 sm:px-10">
          <Link
            className="text-lg font-black tracking-[0.2em] text-cyan-300"
            to="/"
          >
            LEAP
          </Link>
          <nav className="flex items-center gap-4 text-sm sm:gap-6">
            <button
              className="text-slate-400 hover:text-white"
              onClick={() => void supabase.auth.signOut()}
              type="button"
            >
              Log out
            </button>
          </nav>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
