import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext.js";
import { AppLayout } from "./components/AppLayout.js";
import { RoomGate } from "./components/RoomGate.js";
import { HomePage } from "./pages/HomePage.js";
import { CreateRoomPage } from "./pages/CreateRoomPage.js";
import { JoinRoomPage } from "./pages/JoinRoomPage.js";
import { LeaderboardPage } from "./pages/LeaderboardPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { OnboardingPage } from "./pages/OnboardingPage.js";
import { RegisterPage } from "./pages/RegisterPage.js";
import { VerifyPage } from "./pages/VerifyPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { LobbyPage } from "./pages/LobbyPage.js";
import { SettingsPage } from "./pages/SettingsPage.js";
import { GamePage } from "./pages/GamePage.js";
import { RoomExitPage } from "./pages/RoomExitPage.js";
import { SocketProvider } from "./socket/SocketProvider.js";
import { getAuthDestination } from "./auth/authMessages.js";
import { useScrollToTop } from "./hooks/useScrollToTop.js";

function ScrollToTopOnRouteChange() {
  useScrollToTop();
  return null;
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-300">
      Loading LEAP...
    </main>
  );
}

function RequireProfile() {
  const { session, profile, loading, error, emailVerified } = useAuth();
  if (loading) return <LoadingScreen />;
  const destination = getAuthDestination(
    Boolean(session),
    emailVerified,
    Boolean(profile),
  );
  if (destination === "/login" || destination === "/verify")
    return <Navigate replace to={destination} />;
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
  const { session, profile, loading, error, emailVerified } = useAuth();
  if (loading) return <LoadingScreen />;
  const destination = getAuthDestination(
    Boolean(session),
    emailVerified,
    Boolean(profile),
  );
  if (destination === "/login" || destination === "/verify")
    return <Navigate replace to={destination} />;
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
  const { session, profile, loading, emailVerified } = useAuth();
  if (loading) return <LoadingScreen />;
  if (session)
    return (
      <Navigate
        replace
        to={getAuthDestination(true, emailVerified, Boolean(profile))}
      />
    );
  return <LoginPage />;
}

function GuestRegisterOnly() {
  const { session, profile, loading, emailVerified } = useAuth();
  if (loading) return <LoadingScreen />;
  if (session)
    return (
      <Navigate
        replace
        to={getAuthDestination(true, emailVerified, Boolean(profile))}
      />
    );
  return <RegisterPage />;
}

function VerifyGuard() {
  const { session, profile, loading, emailVerified } = useAuth();
  if (loading) return <LoadingScreen />;
  if (session && emailVerified)
    return (
      <Navigate replace to={getAuthDestination(true, true, Boolean(profile))} />
    );
  return <VerifyPage />;
}

export function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <BrowserRouter>
          <ScrollToTopOnRouteChange />
          <Routes>
            <Route path="/login" element={<GuestOnly />} />
            <Route path="/register" element={<GuestRegisterOnly />} />
            <Route path="/verify" element={<VerifyGuard />} />
            <Route path="/onboarding" element={<RequireOnboarding />} />
            <Route element={<RequireProfile />}>
              <Route element={<RoomGate />}>
                <Route element={<AppLayout />}>
                  <Route index element={<HomePage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="profile/:username" element={<ProfilePage />} />
                  <Route path="leaderboard" element={<LeaderboardPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="rooms/create" element={<CreateRoomPage />} />
                  <Route path="rooms/join" element={<JoinRoomPage />} />
                  <Route path="room/:code" element={<LobbyPage />} />
                  <Route path="room/:code/game" element={<GamePage />} />
                  <Route path="room-exit" element={<RoomExitPage />} />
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
