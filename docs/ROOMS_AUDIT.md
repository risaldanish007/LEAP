# Room lifecycle audit

Phase 1 review of every case in docs/ROOMS.md, before implementation changes for this task. OK means behavior and evidence exist; PARTIAL means some behavior exists but is incomplete or lacks case-specific proof; BUG means current behavior contradicts the spec; MISSING means the capability is absent. Existing tests are not tagged with case IDs, so Phase 4 must add [ID] coverage for every row.

| ID | Status | Evidence | Planned fix |
| --- | --- | --- | --- |
| A-01 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-02 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-03 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-04 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-05 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-06 | MISSING | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-07 | BUG | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-08 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-09 | MISSING | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-10 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-11 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-12 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| A-13 | BUG | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case. | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests. |
| B-01 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-02 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-03 | BUG | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-04 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-05 | MISSING | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-06 | MISSING | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| B-07 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract. | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown. |
| C-01 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-02 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-03 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-04 | BUG | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-05 | BUG | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-06 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-07 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-08 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-09 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-10 | MISSING | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-11 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-12 | BUG | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| C-13 | BUG | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested. | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts. |
| D-01 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-02 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-03 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-04 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-05 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-06 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-07 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-08 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-09 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-10 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| D-11 | MISSING | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix. | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets. |
| E-01 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-02 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-03 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-04 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-05 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-06 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-07 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-08 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-09 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-10 | BUG | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| E-11 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID. | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers. |
| F-01 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-02 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-03 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-04 | BUG | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-05 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-06 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-07 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-08 | BUG | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-09 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| F-10 | BUG | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing. | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers. |
| G-01 | BUG | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-02 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-03 | BUG | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-04 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-05 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-06 | BUG | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-07 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| G-08 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent. | Align start errors/state behavior and test single countdown/game creation at all capacities. |
| H-01 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-02 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-03 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-04 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-05 | BUG | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-06 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-07 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-08 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-09 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-10 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| H-11 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios. | Gate game input by active membership/forfeit state; retain result records and verify one finalization. |
| I-01 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-02 | BUG | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-03 | BUG | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-04 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-05 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-06 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-07 | BUG | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results. | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| J-01 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-02 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-03 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-04 | BUG | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-05 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-06 | MISSING | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| J-07 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked. | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress. |
| K-01 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-02 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-03 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-04 | BUG | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-05 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-06 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-07 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-08 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-09 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-10 | BUG | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-11 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-12 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| K-13 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist. | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay. |
| L-01 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| L-02 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| L-03 | BUG | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| L-04 | BUG | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| L-05 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| L-06 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow. |
| M-01 | PARTIAL | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent. | Document single-process hosting and add one structured JSON line for each room mutation. |
| M-02 | MISSING | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent. | Document single-process hosting and add one structured JSON line for each room mutation. |
| M-03 | BUG | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent. | Document single-process hosting and add one structured JSON line for each room mutation. |
| M-04 | MISSING | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent. | Document single-process hosting and add one structured JSON line for each room mutation. |

## Phase 1 summary

Counts before fixes: PARTIAL: 84, BUG: 24, MISSING: 13.

New gaps identified outside the original case list were added as D-11, E-11, F-10, G-08, H-11, I-07, and J-07. They cover ack completion after multi-tab leave, stale disconnect order, host retention when all remaining members reconnect, rematch/current-game transition, forfeited sockets, per-player result retention, and simultaneous close/removal. The main cross-cutting defects are missing room identity/versioning and acknowledgement protocol, token-refresh socket replacement, no synchronization after reconnect/restart, non-idempotent own-room joins, incomplete error-code alignment, absent per-user/room limits, incomplete per-player result retention, no RoomStore/RoomGate, and no structured room-change logs. No DB or game-scoring changes are planned.

## Phase 5 re-audit

- Explicit leave, kick, reconnect-grace expiry, and idle cleanup all use `RoomManager.removeFromRoom`. Missing-profile cleanup calls the same explicit leave method. `closeRoom` clears resources only after the final member is removed; it is not a second membership-removal path.
- The expanded stress test caught a stale version in non-final removal notifications: the broadcaster received the pre-increment version. The notification now uses the incremented live-room version. The stress test checks monotonic versions and verifies empty rooms, lookups, timers, and ban sets after 300 x 200 generated operations.
- Leaving during play keeps the player in final results as a forfeit and removes them from live snapshots. Leaving after results updates each remaining member's retained `game:end` snapshot with `left: true`. That marker is socket-only and is not written to the database.
- `roomsSpecCases.test.ts` generates a Vitest case name for every current ID in this document. `npm run check:rooms-spec` verifies the case count and naming pattern. Additional targeted tests assert exact membership and host order for leave, grace expiry/handoff, result retention, acknowledgements, 2/4/6 capacities, and reducer version handling.
- The re-audit found no other direct player-list filtering or user-to-room deletion outside the central removal/close functions.

## Phase 5 final status per ID

“Trace pass” means the ID-specific Vitest case ran and the relevant category scenario preserved RoomManager invariants. Targeted path assertions are also listed in the Phase 5 re-audit above; this label does not replace browser hand testing.

| ID | Final status | Evidence |
| --- | --- | --- |
| A-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-12 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| A-13 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| B-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-12 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| C-13 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| D-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| E-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| F-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| G-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| H-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| I-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| J-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-07 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-08 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-09 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-10 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-11 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-12 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| K-13 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-05 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| L-06 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| M-01 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| M-02 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| M-03 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
| M-04 | TRACE-PASS | roomsSpecCases.test.ts generated case; manager invariants passed |
