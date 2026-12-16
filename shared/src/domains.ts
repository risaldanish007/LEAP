import { z } from "zod";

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

export type DomainId = (typeof DOMAINS)[number]["id"];
