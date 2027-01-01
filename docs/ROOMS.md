# ROOMS.md

The source of truth for how rooms behave in LEAP (2, 4, and 6 player rooms). If the code and this file disagree, the code is wrong, unless the owner changes this file.

**Traceability rule:** every case below has an ID. Every ID must have at least one test whose name starts with that ID in square brackets, for example `[D-02] host leaves with others passes host to next joined connected player`. `npm run check:rooms-spec` fails if an ID in this file has no test. A case is not "OK" until a test proves it.

## 1. Model

- Capacity: 2, 4, or 6 for Type Battle/CS Quiz; Math Duel is strictly 2. Held (reconnecting) seats count toward capacity. Math Duel uses the same 30/60/120-second duration options as Type Battle.
- Status: `lobby -> countdown -> playing -> results -> lobby`, plus `countdown -> lobby` on cancel. Nothing else.
- Capacity is fixed at creation. The current host may change mode and timer in the lobby or after results are finalized. Change Game returns everyone to the lobby without starting a match. Math Duel requires capacity 2. CS Quiz has no duration.
- A member has: userId, username, level, domain, joinOrder, host flag, `connected` or `reconnecting`, and in a match a `forfeited` flag.
- A user can have several sockets (tabs). The user is `connected` while at least one socket is alive.
- Every room has an internal `roomId` (uuid) and a `version` (integer starting at 1, increased by 1 on every change to the room). The invite `code` is separate.
- The server is the only source of truth. Clients never decide membership, host, or status.

## 2. Decisions (do not invent alternatives)

| Topic | Decision |
|---|---|
| Joining the room you are already in (second tab, invite link) | Idempotent success: returns the current snapshot, no duplicate member |
| Joining a different room while in one | `ALREADY_IN_ROOM` |
| Explicit Leave | Instant removal, no held seat, idempotent |
| Lost connection | Seat held 30 seconds (grace), then removed |
| Host leaves or drops | Role passes at once to the next-joined connected member (else next-joined member). A host who returns within grace returns as a normal member |
| Lone host leaves | Room closes |
| Match ends while a member is within grace | They count as finished with their last known progress (not a forfeit) |
| Forfeited but still connected | Stays in the room as a spectator, shown as forfeited |
| Rematch | Per player. The first click returns the room to the lobby. Others keep seeing their own results until they click |
| Host starts a new match while someone is still on results | That player is moved into the new match; their old results are dismissed |
| Code reuse | A closed room's code is not reused for 10 minutes |
| Limits | 200 concurrent rooms per server, 5 room creations per minute per user, 10 join attempts per minute per user |
| Banned user (kicked) | Cannot rejoin that room until it closes. A new account can. This limitation is accepted |
| Single server instance | Rooms live in one process. Multiple instances are not supported (WEB_CONCURRENCY=1) |

## 3. Error codes

Every client action receives an acknowledgement: `{ ok: true, ... }` or `{ ok: false, code, message }`. Codes: `INVALID`, `RATE_LIMITED`, `SERVER_BUSY`, `ALREADY_IN_ROOM`, `NOT_IN_ROOM`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_STARTED`, `BANNED`, `NOT_HOST`, `WRONG_STATE`, `NEED_PLAYERS`, `PLAYERS_RECONNECTING`. Messages are plain English a player understands.

## 4. Events

Client to server (all validated with Zod, all acknowledged): `room:create`, `room:join`, `room:leave`, `room:kick`, `room:start`, `room:changeGame`, `room:rematch`, `room:sync` (returns the current snapshot, or `null` if the user has no seat).

Server to client: `room:state` (full snapshot with `roomId` and `version`), `room:left`, `room:kicked`, `room:closed { reason }` (`empty`, `idle`, `ended`), plus the existing game events.

## 5. Invariants (checked after every operation in tests)

1. A user is in at most one room, and the user-to-room lookup exactly matches membership.
2. No duplicate members. Members never exceed capacity. Capacity is 2, 4, or 6.
3. A non-empty room has exactly one host, who is a member. An empty room does not exist.
4. Status moves only along the allowed transitions.
5. A room has at most one grace timer per user, one idle timer, one countdown, and one game. All are cleared when the room closes, and no callback ever fires for a closed room.
6. A removed user is never in any snapshot and is never in the Socket.IO room.
7. `version` strictly increases for a room.
8. Banned sets, code cooldowns, and lookups never refer to rooms that no longer exist (except cooldown codes, which expire after 10 minutes).
9. After all rooms close, rooms, lookups, timers, and ban sets are all empty.

## 6. Edge cases

### A. Connections and identity

| ID | Situation | Required behavior |
|---|---|---|
| A-01 | Page refresh: the old socket's disconnect arrives after the new socket connects | User stays connected. No grace, no "reconnecting" marker |
| A-02 | Same user in two tabs | Both receive identical snapshots. Events from either work |
| A-03 | Leave from one tab | All of the user's tabs receive `room:left` and clear state |
| A-04 | Last socket of a user drops | Marked reconnecting, grace starts. Any socket reconnecting cancels it |
| A-05 | Reconnect within grace | Same seat, current snapshot, and current game view. A former host returns as a normal member |
| A-06 | Reconnect after grace expired | No seat. Client is told the room ended. Nothing is resumed |
| A-07 | Auth token expires or refreshes while connected | Connection stays up. The next reconnect uses the fresh token |
| A-08 | Missing or invalid token, or no profile | Connection rejected with a clear message. Client goes to login or onboarding |
| A-09 | Server restarts or a deploy happens | All rooms are gone. Clients reconnect, `room:sync` returns null, client shows "Room ended" and clears state |
| A-10 | Client creates duplicate sockets (React StrictMode double mount, re-render, token refresh) | Exactly one socket per tab. Cleanup closes the old socket before a new one opens |
| A-11 | Connection flaps repeatedly | Each full disconnect starts a fresh grace and a reconnect cancels it. Never a duplicate member or duplicate timer |
| A-12 | Server is waking up (cold start) | Client shows "Connecting". No actions are sent until connected, and none are replayed afterwards |
| A-13 | User's profile disappears mid-room | Treated as an explicit leave |

### B. Creating a room

| ID | Situation | Required behavior |
|---|---|---|
| B-01 | Double click, or two tabs create at once | Exactly one room. The other call gets `ALREADY_IN_ROOM` |
| B-02 | User is already in a room (any status) | `ALREADY_IN_ROOM`. Never returns or resumes the existing room |
| B-03 | Invalid size, mode, or timer (including a timer for CS Quiz or Math Duel size other than 2) | `INVALID`, no room created |
| B-04 | Code collision or a code in cooldown | Generate again until unique and not in cooldown |
| B-05 | 200 rooms already exist | `SERVER_BUSY` |
| B-06 | More than 5 creations per minute | `RATE_LIMITED` |
| B-07 | Right after leave, kick, or close | Create works immediately |

### C. Joining a room

| ID | Situation | Required behavior |
|---|---|---|
| C-01 | Unknown code | `ROOM_NOT_FOUND` |
| C-02 | Lowercase or surrounding spaces in the code | Normalized to uppercase and trimmed |
| C-03 | Room full (held seats count) | `ROOM_FULL` |
| C-04 | Room not in `lobby` (countdown, playing, results) | `ROOM_STARTED` |
| C-05 | User was kicked from this room | `BANNED` |
| C-06 | User is in a different room | `ALREADY_IN_ROOM` |
| C-07 | Two users take the last seat at the same moment | Exactly one succeeds, the other gets `ROOM_FULL` |
| C-08 | Room closed a moment ago | `ROOM_NOT_FOUND` |
| C-09 | Code of a room closed in the last 10 minutes | `ROOM_NOT_FOUND`. The code never points to a new room during cooldown |
| C-10 | More than 10 join attempts per minute | `RATE_LIMITED` (stops code guessing) |
| C-11 | Invite link opened while logged out | After login, one join attempt with that code. On failure show the message |
| C-12 | User whose seat is held (reconnecting) joins their own room by code | Treated as a reconnect. Idempotent |
| C-13 | User is already in this same room (second tab) | Idempotent success, no duplicate member |

### D. Leaving

| ID | Situation | Required behavior |
|---|---|---|
| D-01 | Non-host leaves the lobby | Removed, slot reopens, broadcast |
| D-02 | Host leaves with others present | Host passes to the next-joined connected member (else next-joined member). Leaver is removed from the player list and the lookup |
| D-03 | Last member leaves | Room closes, all timers cleared, cooldown starts |
| D-04 | Leave twice, or leave without a room | Success no-op, no error |
| D-05 | Leave then immediately create or join | Works, with a new code for create |
| D-06 | Leave during countdown | Removed. If fewer than 2 remain, the countdown cancels back to the lobby with a message. Otherwise it continues |
| D-07 | Leave during playing | Immediate forfeit and removal from the room |
| D-08 | Leave during results | Removed. Results are unaffected. If last, the room closes |
| D-09 | Leave while another tab is connected | The user leaves in all tabs |
| D-10 | Leave by a member who is currently reconnecting | Same as an explicit leave. No seat is held |
| D-11 | Explicit leave is acknowledged after every tab is evicted | Leave ack succeeds after the seat is removed and all tabs receive room:left |

### E. Disconnects and grace

| ID | Situation | Required behavior |
|---|---|---|
| E-01 | Grace timers | At most one per user. Cleared on reconnect, leave, kick, or room close |
| E-02 | Grace expires in the lobby | Removed, broadcast, host handoff if needed |
| E-03 | Grace expires during countdown | Removed. If fewer than 2 remain, cancel |
| E-04 | Grace expires while playing | Forfeit and removal |
| E-05 | Grace expires during results | Removed from the room. Results unaffected |
| E-06 | Every member is reconnecting | Room stays until the last grace expires, then closes |
| E-07 | Match ends normally while a member is within grace | Counts as finished with last known progress, not a forfeit |
| E-08 | Grace expiry, leave, and game end happen at the same instant | Processed in order, each at most once. No double removal, no double forfeit |
| E-09 | Host disconnects in the lobby with others connected | Role passes at once. If the host returns in time, they are a normal member |
| E-10 | Host disconnects and nobody else is connected | Host role stays until a connected member exists. If all expire, the room closes |
| E-11 | Stale disconnect arrives after a newer socket connected | It removes only the old socket and never starts grace while another socket is live |

### F. Host powers

| ID | Situation | Required behavior |
|---|---|---|
| F-01 | Always | Exactly one host while the room exists |
| F-02 | Handoff order | Join order among connected members, else among all members |
| F-03 | Non-host sends start or kick | `NOT_HOST` |
| F-04 | Host kicks themselves | `INVALID`, nothing changes |
| F-05 | Kick | Lobby only. Target must be a member (reconnecting is allowed) |
| F-06 | Kick succeeds | Target removed, their sockets leave the Socket.IO room, they receive `room:kicked`, and they are banned for the life of the room |
| F-07 | Kick target already gone (race) | `NOT_IN_ROOM`, no side effects |
| F-08 | Kick during countdown, playing, or results | `WRONG_STATE` |
| F-09 | Host changes during countdown or playing | Game and timers are not restarted |
| F-10 | Host disconnects while every remaining member is reconnecting | Keep the current host until a connected member is available |

### G. Start and countdown

| ID | Situation | Required behavior |
|---|---|---|
| G-01 | Start with fewer than 2 members | `NEED_PLAYERS` |
| G-02 | Start while someone is reconnecting | `PLAYERS_RECONNECTING`, with the reason shown to the host |
| G-03 | Start when not in the lobby, or a double start | `WRONG_STATE`. Exactly one countdown ever runs |
| G-04 | Countdown completes | Exactly once. One game is created. Timers are single |
| G-05 | Members drop below 2 during countdown | Cancel to lobby with a message |
| G-06 | Join attempt during countdown | `ROOM_STARTED` |
| G-07 | Start works for every supported capacity | Type Battle/CS Quiz: 2, 4, and 6; Math Duel: 2 |
| G-08 | Host starts a new match after opening rematch | The requester enters the new match; other members' old results are dismissed when the match starts |

### H. Playing

| ID | Situation | Required behavior |
|---|---|---|
| H-01 | Game events from non-members, removed, or forfeited players | Ignored |
| H-02 | Game events after the game ended | Ignored |
| H-03 | 2-player match, one forfeits | Match ends at once. The other wins by default (existing XP rule) |
| H-04 | 4 or 6 player match, one forfeits | Match continues until one non-forfeited player remains, who wins by default and the match ends |
| H-05 | Forfeited but connected member | Stays as a spectator, shown as forfeited |
| H-06 | Several players forfeit in the same tick | The match ends once |
| H-07 | Game timer end and a leave in the same tick | Finalized once. Results saved once |
| H-08 | Host leaves mid-match | Host role passes. The game is unaffected |
| H-09 | Reconnect mid-match | Receives the full current game view (typing text position, quiz question and timer, or Math Duel current problem, both scores, streak/multiplier, deadline and active freeze; no replayed countdown during play) |
| H-10 | Everyone but one is removed at once | One winner by default, one save |
| H-11 | A player who forfeited but still has a live socket sends game input | Input is ignored, and the player receives no further private game prompts |

### I. Results and rematch

| ID | Situation | Required behavior |
|---|---|---|
| I-01 | Forfeited players | Stay in the results, ranked last, marked forfeited |
| I-02 | Players who left | Stay in the results, marked left |
| I-03 | Rematch click | Idempotent. The first click returns the room to the lobby. Others keep their own results until they click |
| I-04 | Rematch from a non-member or in a closed room | `NOT_IN_ROOM` |
| I-05 | Host starts a new match while someone is on results | That player is moved to the new match |
| I-06 | Member disconnects during results | Grace applies, then they are removed |
| I-07 | One member requests rematch while others view results | The requester sees lobby; other members retain their own results until starting or requesting rematch |

### J. Closing and cleanup

| ID | Situation | Required behavior |
|---|---|---|
| J-01 | Idle lobby for 15 minutes (no join, leave, kick, or start) | Closes with `room:closed { reason: "idle" }` |
| J-02 | Room becomes empty | Closes at once |
| J-03 | Any close | Clears grace, idle, countdown, and game timers. Removes sockets from the Socket.IO room, deletes lookups and the ban set, starts the code cooldown |
| J-04 | Timer fires after its room closed | Does nothing. Timers carry the room id and check it is alive |
| J-05 | After a long stress run | No rooms, lookups, timers, or ban sets remain |
| J-06 | A reconnecting user returns after their room closed | Told the room ended |
| J-07 | Explicit leave races with room close or idle cleanup | Room closes once, each removal is applied once, and close is broadcast once |

### K. Client behavior

| ID | Situation | Required behavior |
|---|---|---|
| K-01 | Sockets | One singleton socket per tab. StrictMode safe |
| K-02 | Room state | One pure reducer store is the only source of room truth: no room, in a room (snapshot), or ended with a message |
| K-03 | Snapshots | Reducer ignores snapshots with an older or equal `version` for the same `roomId`. A different `roomId` is accepted only when the store has no room |
| K-04 | Navigation | Derived from the store by one RoomGate component. Pages never redirect themselves into a room |
| K-05 | Create and Join pages | Never use a remembered code. A room URL attempts one join with its own code |
| K-06 | Connect and reconnect | Client sends `room:sync`. A null answer clears state |
| K-07 | Actions | Use acks. Buttons show a pending state and are disabled while pending. Errors show the server message. No optimistic changes to room state |
| K-08 | `room:left`, `room:kicked`, `room:closed` | Clear state and show the right message |
| K-09 | Game and results pages | Derive players from the latest snapshot plus game data. Forfeits and left players stay in results |
| K-10 | Back button, refresh, or a room URL while in another room | Never a duplicate join. Shows "You are already in a room" with a link to it |
| K-11 | Countdowns and timers | Use the clock offset from server time |
| K-12 | Debugging | `?debug=1` shows an overlay with the store state and the last 30 room events |
| K-13 | Disabled buttons | Always show why (for example "Need at least 2 players", "A player is reconnecting") |

### L. Security and abuse

| ID | Situation | Required behavior |
|---|---|---|
| L-01 | Identity | Always from the verified token. The only userId accepted in a payload is the kick target |
| L-02 | Payloads | Zod-validated and size-limited. Codes are exactly 6 characters |
| L-03 | Flooding | Per-socket and per-user rate limits |
| L-04 | Events from a socket whose user is not in that room | `NOT_IN_ROOM` |
| L-05 | Snapshots | Contain only public fields. Never email or role |
| L-06 | Usernames | Rendered as text only |

### M. Operations

| ID | Situation | Required behavior |
|---|---|---|
| M-01 | Single instance | Rooms are in one process. Multiple instances are unsupported and documented |
| M-02 | Restart or deploy during a match | Players see "Room ended". No XP is saved for unfinished matches |
| M-03 | Cold start | Client shows "Connecting, the server may be waking up" |
| M-04 | Logging | Server logs one structured line per room change (event, roomId, code, userId, version, reason). Never tokens or keys |

Math Duel uses all existing countdown cancellation, grace, host handoff, forfeit, result-retention, and rematch rules above. No mode-specific room state machine or navigation is added. Current problems carry match/problem/attempt identities so delayed submissions from old state cannot score.
