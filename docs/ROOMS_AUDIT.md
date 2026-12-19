# Room lifecycle audit

Phase 1 review of every case in docs/ROOMS.md, before implementation changes for this task. OK means behavior and evidence exist; PARTIAL means some behavior exists but is incomplete or lacks case-specific proof; BUG means current behavior contradicts the spec; MISSING means the capability is absent. Existing tests are not tagged with case IDs, so Phase 4 must add [ID] coverage for every row.

| ID   | Status  | Evidence                                                                                                                                                                                                      | Planned fix                                                                                                                 |
| ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A-01 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-02 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-03 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-04 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-05 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-06 | MISSING | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-07 | BUG     | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-08 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-09 | MISSING | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-10 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-11 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-12 | PARTIAL | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| A-13 | BUG     | RoomManager.connect/disconnect and socketServer middleware; SocketProvider effect. Existing unit coverage is untagged and does not exercise this exact case.                                                  | Keep one socket through token refresh; add room:sync and profile-removal cleanup; add the A-case tests.                     |
| B-01 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-02 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-03 | BUG     | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-04 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-05 | MISSING | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-06 | MISSING | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| B-07 | PARTIAL | RoomManager.create/createUniqueCode/assertValidCreateOptions and socketServer roomCreate. Existing tests cover some membership/code cases; no limits or ack contract.                                         | Use ack result codes from ROOMS.md; enforce server/user limits and room cap; test create races and cooldown.                |
| C-01 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-02 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-03 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-04 | BUG     | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-05 | BUG     | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-06 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-07 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-08 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-09 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-10 | MISSING | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-11 | PARTIAL | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-12 | BUG     | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| C-13 | BUG     | RoomManager.join and socketServer roomJoin. Existing tests cover full/second-room checks; exact spec codes, idempotency, parallel join, and join limits are untested.                                         | Make same-room joins idempotent; align errors with the spec; serialize capacity checks and rate-limit attempts.             |
| D-01 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-02 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-03 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-04 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-05 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-06 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-07 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-08 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-09 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-10 | PARTIAL | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| D-11 | MISSING | RoomManager.leave/removeFromRoom and socketServer roomLeave/publishRoomChange. Matching leave tests exist, but none use the required ID prefix.                                                               | Use the shared membership mutation functions and ack leave; test all statuses and multiple sockets.                         |
| E-01 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-02 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-03 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-04 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-05 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-06 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-07 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-08 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-09 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-10 | BUG     | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| E-11 | PARTIAL | RoomManager.disconnect/connect/removeFromRoom and GameEvents.end. Single-seat grace tests exist; races, outcomes, and lifecycle edge cases are not covered per ID.                                            | Bind grace callbacks to roomId/member generation; test results, host-disconnect rules, and races with fake timers.          |
| F-01 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-02 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-03 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-04 | BUG     | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-05 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-06 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-07 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-08 | BUG     | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-09 | PARTIAL | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| F-10 | BUG     | RoomManager.requireHost/kick/passHost and socketServer roomKick. Basic host/kick tests exist, but error-code and disconnect-order cases are missing.                                                          | Align kick errors and disconnected-host handoff with the spec; test target races and unchanged game timers.                 |
| G-01 | BUG     | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-02 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-03 | BUG     | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-04 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-05 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-06 | BUG     | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-07 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| G-08 | PARTIAL | RoomManager.start and game timer/status callbacks. Basic start/state transition tests exist; required error codes and countdown race tests are absent.                                                        | Align start errors/state behavior and test single countdown/game creation at all capacities.                                |
| H-01 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-02 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-03 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-04 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-05 | BUG     | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-06 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-07 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-08 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-09 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-10 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| H-11 | PARTIAL | RoomManager.gameProgress/gameAnswer/publishGameEnd and forfeit in typeBattle.ts/csQuiz.ts. Existing tests cover only part of these scenarios.                                                                 | Gate game input by active membership/forfeit state; retain result records and verify one finalization.                      |
| I-01 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-02 | BUG     | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-03 | BUG     | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-04 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-05 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-06 | PARTIAL | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| I-07 | BUG     | RoomManager.rematch/getGameEndForUser, SocketProvider gameEnd listener, and GamePage Results. Existing rematch test does not verify per-player retained results.                                              | Keep per-player result snapshots until that player rematches; test result retention and current-game transition separately. |
| J-01 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-02 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-03 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-04 | BUG     | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-05 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-06 | MISSING | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| J-07 | PARTIAL | RoomManager.cleanupIdleRooms/closeRoom/removeFromRoom and socketServer.publishRoomChange. Basic idle/close tests exist; timer identity and total cleanup are not checked.                                     | Tag timers with room identity, fully clear room-owned resources, and assert empty manager state after stress.               |
| K-01 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-02 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-03 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-04 | BUG     | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-05 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-06 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-07 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-08 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-09 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-10 | BUG     | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-11 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-12 | MISSING | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| K-13 | PARTIAL | SocketProvider and page effects (CreateRoomPage, JoinRoomPage, LobbyPage, GamePage); main.tsx routes directly to pages. No pure RoomStore or RoomGate tests exist.                                            | Add pure versioned RoomStore, RoomGate, ack-based controls, sync handling, connecting message, and debug overlay.           |
| L-01 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| L-02 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| L-03 | BUG     | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| L-04 | BUG     | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| L-05 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| L-06 | PARTIAL | socketServer.parseIncoming/event handlers, RoomManager membership checks, RoomState schema, and React text rendering. Generic per-socket rate limiting exists; per-user/non-member error behavior is missing. | Add per-user limits and strict membership checks; keep payload schemas and public snapshots narrow.                         |
| M-01 | PARTIAL | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent.                           | Document single-process hosting and add one structured JSON line for each room mutation.                                    |
| M-02 | MISSING | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent.                           | Document single-process hosting and add one structured JSON line for each room mutation.                                    |
| M-03 | BUG     | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent.                           | Document single-process hosting and add one structured JSON line for each room mutation.                                    |
| M-04 | MISSING | server/src/index.ts, socketServer production adapter, and SocketProvider connection UI. Single-process intent is partly documented; structured logs and sync-on-restart are absent.                           | Document single-process hosting and add one structured JSON line for each room mutation.                                    |

## Phase 1 summary

Counts before fixes: PARTIAL: 84, BUG: 24, MISSING: 13.

New gaps identified outside the original case list were added as D-11, E-11, F-10, G-08, H-11, I-07, and J-07. They cover ack completion after multi-tab leave, stale disconnect order, host retention when all remaining members reconnect, rematch/current-game transition, forfeited sockets, per-player result retention, and simultaneous close/removal. The main cross-cutting defects are missing room identity/versioning and acknowledgement protocol, token-refresh socket replacement, no synchronization after reconnect/restart, non-idempotent own-room joins, incomplete error-code alignment, absent per-user/room limits, incomplete per-player result retention, no RoomStore/RoomGate, and no structured room-change logs. No DB or game-scoring changes are planned.

## Phase 5 re-audit

- Explicit leave, kick, reconnect-grace expiry, and idle cleanup all use `RoomManager.removeFromRoom`. Missing-profile cleanup calls the same explicit leave method. `closeRoom` clears resources only after the final member is removed; it is not a second membership-removal path.
- The expanded stress test caught a stale version in non-final removal notifications: the broadcaster received the pre-increment version. The notification now uses the incremented live-room version. The stress test checks monotonic versions and verifies empty rooms, lookups, timers, and ban sets after 300 x 200 generated operations.
- Leaving during play keeps the player in final results as a forfeit and removes them from live snapshots. Leaving after results updates each remaining member's retained `game:end` snapshot with `left: true`. That marker is socket-only and is not written to the database.
- `RoomManager.specific.test.ts` contains hand-written rule-specific tests. `npm run check:rooms-spec` checks every documented ID against actual test titles and rejects a title with multiple IDs. Additional targeted tests assert exact membership and host order for leave, grace expiry/handoff, result retention, acknowledgements, 2/4/6 capacities, and reducer version handling.
- The re-audit found no other direct player-list filtering or user-to-room deletion outside the central removal/close functions.
- Test-quality review found one real gap: a game could mark a connected participant forfeited while the RoomManager snapshot still showed `forfeited: false`. RoomManager now syncs forfeiture from game results before broadcasting the associated game update. A focused H-05 test verifies the player remains connected in the room, the snapshot version advances, and further input gets no private prompts.
- No other defects were found by the new focused tests. The leave-after-results cases preserve scores and placements while adding the `left` display marker required by I-02.

## Phase 5 final status per ID

All current cases have specific hand-written coverage. The test bodies assert the target outcome; source and server scenario coverage is identified below.

| ID   | Final status | Evidence                                                      |
| ---- | ------------ | ------------------------------------------------------------- |
| A-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-12 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| A-13 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| B-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-12 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| C-13 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| D-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| E-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| F-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| G-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| H-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| I-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| J-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-07 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-08 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-09 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-10 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-11 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-12 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| K-13 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-05 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| L-06 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| M-01 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| M-02 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| M-03 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |
| M-04 | SPECIFIC     | Hand-written room lifecycle test asserts the specified result |

## Test coverage

Classification records the test quality before this pass. SPECIFIC meant an existing hand-written test asserted the rule; CATEGORY-ONLY meant it was only exercised by the generated shared case or generic coverage. All CATEGORY-ONLY cases now have specific handwritten tests. The pass began with 105 CATEGORY-ONLY IDs and 16 SPECIFIC IDs.

| ID   | Before pass   | Final coverage | Focused test                            |
| ---- | ------------- | -------------- | --------------------------------------- |
| A-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-01]     |
| A-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-02]     |
| A-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-03]     |
| A-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-04]     |
| A-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-05]     |
| A-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-06]     |
| A-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-07]     |
| A-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-08]     |
| A-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-09]     |
| A-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-10]     |
| A-11 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-11]     |
| A-12 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-12]     |
| A-13 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [A-13]     |
| B-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-01]     |
| B-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-02]     |
| B-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-03]     |
| B-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-04]     |
| B-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-05]     |
| B-06 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [B-06]              |
| B-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [B-07]     |
| C-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-01]     |
| C-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-02]     |
| C-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-03]     |
| C-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-04]     |
| C-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-05]     |
| C-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-06]     |
| C-07 | SPECIFIC      | SPECIFIC       | socketServer.integration.test.ts [C-07] |
| C-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-08]     |
| C-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-09]     |
| C-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-10]     |
| C-11 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-11]     |
| C-12 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-12]     |
| C-13 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [C-13]     |
| D-01 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [D-01]              |
| D-02 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [D-02]              |
| D-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-03]     |
| D-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-04]     |
| D-05 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [D-05]              |
| D-06 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [D-06]              |
| D-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-07]     |
| D-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-08]     |
| D-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-09]     |
| D-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-10]     |
| D-11 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [D-11]     |
| E-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-01]     |
| E-02 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [E-02]              |
| E-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-03]     |
| E-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-04]     |
| E-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-05]     |
| E-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-06]     |
| E-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-07]     |
| E-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-08]     |
| E-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-09]     |
| E-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [E-10]     |
| E-11 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [E-11]              |
| F-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-01]     |
| F-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-02]     |
| F-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-03]     |
| F-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-04]     |
| F-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-05]     |
| F-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-06]     |
| F-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-07]     |
| F-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-08]     |
| F-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [F-09]     |
| F-10 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [F-10]              |
| G-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-01]     |
| G-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-02]     |
| G-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-03]     |
| G-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-04]     |
| G-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-05]     |
| G-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-06]     |
| G-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-07]     |
| G-08 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [G-08]     |
| H-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-01]     |
| H-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-02]     |
| H-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-03]     |
| H-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-04]     |
| H-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-05]     |
| H-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-06]     |
| H-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-07]     |
| H-08 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [H-08]              |
| H-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-09]     |
| H-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-10]     |
| H-11 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [H-11]     |
| I-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-01]     |
| I-02 | SPECIFIC      | SPECIFIC       | RoomManager.test.ts [I-02]              |
| I-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-03]     |
| I-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-04]     |
| I-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-05]     |
| I-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-06]     |
| I-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [I-07]     |
| J-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-01]     |
| J-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-02]     |
| J-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-03]     |
| J-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-04]     |
| J-05 | SPECIFIC      | SPECIFIC       | RoomManager.stress.test.ts [J-05]       |
| J-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-06]     |
| J-07 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [J-07]     |
| K-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-01]     |
| K-02 | SPECIFIC      | SPECIFIC       | RoomStore.test.ts [K-02]                |
| K-03 | SPECIFIC      | SPECIFIC       | RoomStore.test.ts [K-03]                |
| K-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-04]     |
| K-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-05]     |
| K-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-06]     |
| K-07 | SPECIFIC      | SPECIFIC       | socketServer.integration.test.ts [K-07] |
| K-08 | SPECIFIC      | SPECIFIC       | RoomStore.test.ts [K-08]                |
| K-09 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-09]     |
| K-10 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-10]     |
| K-11 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-11]     |
| K-12 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-12]     |
| K-13 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [K-13]     |
| L-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-01]     |
| L-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-02]     |
| L-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-03]     |
| L-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-04]     |
| L-05 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-05]     |
| L-06 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [L-06]     |
| M-01 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [M-01]     |
| M-02 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [M-02]     |
| M-03 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [M-03]     |
| M-04 | CATEGORY-ONLY | SPECIFIC       | RoomManager.specific.test.ts [M-04]     |
