import type { LeaderboardResponse, Profile } from "@leap/shared";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${apiUrl}/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "error" in payload
        ? String(payload.error)
        : "Request failed. Please try again.";
    throw new Error(message);
  }

  return payload as T;
}

export async function getMyProfile(token: string): Promise<Profile | null> {
  return apiRequest<Profile | null>("/me", token);
}

export async function getLeaderboard(
  token: string,
): Promise<LeaderboardResponse> {
  return apiRequest<LeaderboardResponse>("/leaderboard", token);
}
