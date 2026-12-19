import React from "react";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext.js";
import { AppLayout } from "./components/AppLayout.js";
import { HomePage } from "./pages/HomePage.js";
import { CreateRoomPage } from "./pages/CreateRoomPage.js";
import { JoinRoomPage } from "./pages/JoinRoomPage.js";
import { LeaderboardPage } from "./pages/LeaderboardPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { OnboardingPage } from "./pages/OnboardingPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { LobbyPage } from "./pages/LobbyPage.js";
import { SettingsPage } from "./pages/SettingsPage.js";
import { GamePage } from "./pages/GamePage.js";
import { RoomGate } from "./components/RoomGate.js";
import { SocketProvider } from "./socket/SocketProvider.js";
import "./style.css";

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-300">
      Loading LEAP...
    </main>
  );
}

function RequireProfile() {
  const { session, profile, loading, error } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate replace to="/login" />;
  if (error)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 px-6 text-amber-200">
        {error}
      </main>
    );
  if (!profile) return <Navigate replace to="/onboarding" />;
  return <Outlet />;
}

function RequireOnboarding() {
  const { session, profile, loading, error } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate replace to="/login" />;
  if (error)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 px-6 text-amber-200">
        {error}
      </main>
    );
  if (profile) return <Navigate replace to="/" />;
  return <OnboardingPage />;
}

function GuestOnly() {
  const { session, profile, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (session) return <Navigate replace to={profile ? "/" : "/onboarding"} />;
  return <LoginPage />;
}

function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<GuestOnly />} />
            <Route path="/onboarding" element={<RequireOnboarding />} />
            <Route element={<RequireProfile />}>
              <Route element={<RoomGate />}>
                <Route element={<AppLayout />}>
                  <Route index element={<HomePage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="leaderboard" element={<LeaderboardPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="rooms/create" element={<CreateRoomPage />} />
                  <Route path="rooms/join" element={<JoinRoomPage />} />
                  <Route path="room/:code" element={<LobbyPage />} />
                  <Route path="room/:code/game" element={<GamePage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate replace to="/" />} />
          </Routes>
        </BrowserRouter>
      </SocketProvider>
    </AuthProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
