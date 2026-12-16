import { z } from "zod";

export function createGreeting(name: string): string {
  return `Hello from LEAP ${name}`;
}

export const DOMAINS = [
  {
    id: "python-dev",
    name: "Python Dev",
    description: "Build applications and tools with Python.",
  },
  {
    id: "mern",
    name: "MERN",
    description:
      "Build full stack apps with MongoDB, Express, React, and Node.js.",
  },
  {
    id: "dotnet",
    name: ".NET",
    description: "Build applications with .NET and C#.",
  },
  {
    id: "data-science",
    name: "Data Science",
    description:
      "Explore data with statistics, experiments, and machine learning.",
  },
  {
    id: "data-analyst",
    name: "Data Analyst",
    description: "Turn business data into reports, dashboards, and insights.",
  },
  {
    id: "testing",
    name: "Testing",
    description: "Check software quality with testing and automation.",
  },
  {
    id: "flutter",
    name: "Flutter",
    description: "Create cross-platform apps with Flutter and Dart.",
  },
  {
    id: "ui-ux",
    name: "UI/UX",
    description: "Design clear, useful, and accessible digital experiences.",
  },
  {
    id: "react-angular",
    name: "React / Angular",
    description:
      "Build web interfaces with React or Angular without the full MERN stack.",
  },
] as const;

export const domainIdSchema = z.enum(
  DOMAINS.map((domain) => domain.id) as [
    (typeof DOMAINS)[number]["id"],
    ...(typeof DOMAINS)[number]["id"][],
  ],
);

const blockedUsernameTerms = ["fuck", "shit", "bitch", "asshole", "cunt"];

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters.")
  .max(16, "Username must be at most 16 characters.")
  .regex(/^[A-Za-z0-9_]+$/, "Use only letters, numbers, and underscores.")
  .refine(
    (username) =>
      !blockedUsernameTerms.some((term) =>
        username.toLowerCase().includes(term),
      ),
    "Username contains inappropriate language.",
  );

export const profileCreateSchema = z.object({
  username: usernameSchema,
  domain: domainIdSchema,
});

export const profileDomainSchema = z.object({ domain: domainIdSchema });

export const DOMAIN_CHANGE_COOLDOWN_DAYS = 30;

export type DomainId = (typeof DOMAINS)[number]["id"];

export interface Profile {
  id: string;
  username: string;
  domain: DomainId;
  domain_changed_at: string | null;
  xp: number;
  level: number;
  best_wpm: number;
  role: string;
  created_at: string;
}
