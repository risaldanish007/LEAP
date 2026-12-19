import { createServer } from "node:http";
import express from "express";
import { createGreeting } from "@leap/shared";
import { createRateLimiter } from "./lib/rateLimit.js";
import { supabaseAdmin } from "./lib/supabaseAdmin.js";
import { RoomManager } from "./rooms/RoomManager.js";
import { createProductionRoomSocketServer } from "./rooms/socketServer.js";
import { TypeBattleGame } from "./games/typeBattle.js";
import { CsQuizGame, loadQuizQuestions } from "./games/csQuiz.js";
import { MatchSaveService } from "./games/saveMatch.js";
import { profileRouter } from "./routes/profile.js";

const app = express();
const httpServer = createServer(app);
const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";
const matchSaveService = new MatchSaveService(supabaseAdmin);
const quizQuestions = loadQuizQuestions();
const roomManager = new RoomManager({
  gameFactory: (mode, events) =>
    mode === "cs-quiz"
      ? new CsQuizGame(events, quizQuestions)
      : new TypeBattleGame(events),
  saveMatch: (input) => matchSaveService.save(input),
});
await createProductionRoomSocketServer(httpServer, clientOrigin, roomManager);

const port = Number(process.env.PORT ?? 3000);

app.use((request, response, next) => {
  const origin = request.header("origin");
  if (origin === clientOrigin) {
    response.setHeader("Access-Control-Allow-Origin", clientOrigin);
    response.setHeader("Vary", "Origin");
    response.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    response.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PATCH, OPTIONS",
    );
  }
  if (request.method === "OPTIONS") {
    response.sendStatus(origin === clientOrigin ? 204 : 403);
    return;
  }
  next();
});

app.use(express.json());
app.use("/api", createRateLimiter(), profileRouter);

app.get("/health", (_request, response) => {
  response.type("text/plain").send(createGreeting("Server"));
});

httpServer.listen(port, () => {
  console.log(`LEAP server listening on http://localhost:${port}`);
});
