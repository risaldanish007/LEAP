import type { LeaderboardResponse, Profile } from "@leap/shared";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  return (await apiRequestWithStatus<T>(path, token, options)).data;
}

export async function apiRequestWithStatus<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<{ data: T; status: number }> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const code =
      typeof payload === "object" && payload !== null && "code" in payload
        ? payload.code
        : null;
    const message =
      code === "USERNAME_TAKEN"
        ? "This username is already taken. Please choose another."
        : typeof payload === "object" && payload !== null && "error" in payload
          ? String(payload.error)
          : "Server error. Please try again.";
    throw new Error(message);
  }

  return { data: payload as T, status: response.status };
}

export async function getMyProfile(token: string): Promise<Profile | null> {
  return apiRequest<Profile | null>("/me", token);
}

export async function getLeaderboard(
  token: string,
  category: "overall" | "type-battle" | "cs-quiz" | "math-duel" = "overall",
  time: "all-time" | "12h" = "all-time",
): Promise<LeaderboardResponse> {
  const query = new URLSearchParams({ category, time });
  return apiRequest<LeaderboardResponse>(`/leaderboard?${query}`, token);
}
