# AGENTS.md

## Project

LEAP is a real-time multiplayer web arena for students and developers. Players create an account, host or join a room with an invite code, and battle in short games (typing, IT quiz, math, coding). Matches award XP, levels, and leaderboard rank.

The owner is new to these tools. Keep code simple and readable, avoid clever abstractions, and explain what you changed after each task.

## Stack

- Language: TypeScript (strict mode) everywhere
- Client: React + Vite + Tailwind CSS
- Server: Node.js (20+) + Express + Socket.IO
- Database and auth: Supabase (Postgres + Supabase Auth)
- Validation: Zod (all incoming socket events and API bodies)
- Tests: Vitest (focus on game logic: scoring, XP, matching)
- Monorepo: npm workspaces

## Folder layout

```
leap/
├── AGENTS.md
├── docs/
│   ├── GAME_RULES.md       # modes, constants, XP formula, domains
│   └── ARCHITECTURE.md     # match flow, socket events, database tables
├── client/                 # React app (pages, components, socket hook)
├── server/
│   └── src/
│       ├── rooms/          # room manager and room state machine
│       ├── games/          # one file per game mode
│       ├── routes/         # REST endpoints (profile, leaderboard)
│       └── lib/            # supabase client, auth, validation
└── shared/                 # types, socket event names, constants
```

`shared/` is the single source of truth for socket event names, payload types, domain IDs, and game constants. Client and server must import from it. Never duplicate these.

## Hard rules (do not break these)

1. **The server is authoritative.** Timers, scores, who answered first, and all XP writes happen on the server only. The client only displays state and sends player input.
2. **Never send secrets to the client.** Do not send seeds, answers, alias lists, or hidden test cases. Send one question or problem at a time.
3. **Clients never write XP, level, or match results.** Only the server, using the Supabase service-role key, writes them. Row Level Security must block client writes to `profiles`.
4. **Secrets live in `.env` files** that are listed in `.gitignore`. Never hardcode keys. Provide a `.env.example` with variable names and no values.
5. **Authenticate every socket.** The client sends its Supabase access token on connect, and the server verifies it. Identify players by user ID, never by anything the client claims.
6. **Validate every incoming event with Zod** and rate-limit per socket. Reject anything invalid with a clear `error` event.
7. **Award XP exactly once per match**, in one database write keyed by match ID.
8. **Rooms live in server memory.** If a room no longer exists, tell the client "Room ended" rather than crashing.
9. **Every game mode implements the same interface** (`start`, `onPlayerEvent`, `tick`, `getResults`) so the room manager never needs to know which game is running.

## Game rules

All game rules, constants, and the XP formula are in `docs/GAME_RULES.md`. The architecture, socket events, and database schema are in `docs/ARCHITECTURE.md`. Read the relevant file before starting a task and follow it exactly. If a rule seems wrong or missing, ask instead of inventing one.

## Build phases

Only build the current phase. Do not start the next phase until the owner confirms the current one works on the deployed site.

1. **Phase 1 (current):** monorepo skeleton, auth + domain picker, rooms and lobby, Type Battle, XP and levels, global leaderboard, deployment. Then CS Quiz.
2. **Phase 2:** domain leaderboard, titles (Math Duel game and its leaderboard are owner-approved and deployed)
3. **Phase 3:** friends list and friends leaderboard, badges
4. **Phase 4:** Code Battle (Judge0 + AI tiebreaker)

## How to work

- Do **one small slice per task**. Do not build features that were not asked for.
- Before writing code for a new slice, give a short plan (files you will touch).
- Do not add new dependencies without saying why.
- After each task, give: (1) a short summary of what changed, (2) the exact commands to run it, (3) how to test it by hand, ideally with two browser tabs and two accounts.
- Add Vitest tests for scoring, XP, and answer-matching logic.
- Do not commit or push. The owner commits after testing.
- If you make the same mistake twice, say so and propose a new rule for this file.

## Commands

These scripts should exist after the skeleton is set up. Keep them working.

```
npm install          # install all workspaces
npm run dev          # run client and server together
npm run build        # build everything
npm run test         # run Vitest
npm run lint         # ESLint + Prettier check
npm run typecheck    # tsc across all workspaces
```

## Code style

- Strict TypeScript, no `any` unless justified in a comment
- Small files, clear names, comments that explain why rather than what
- Environment variable names are defined once and documented in `.env.example`
- Desktop-first UI. Mobile is not a goal for typing games.
