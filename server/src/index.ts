import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import { createGreeting } from "@leap/shared";

const app = express();
const httpServer = createServer(app);
const socketServer = new Server(httpServer, {
  cors: { origin: "http://localhost:5173" },
});

const port = Number(process.env.PORT ?? 3000);

app.get("/health", (_request, response) => {
  response.type("text/plain").send(createGreeting("Server"));
});

socketServer.on("connection", (socket) => {
  socket.emit("server:ready", createGreeting("Server"));
});

httpServer.listen(port, () => {
  console.log(`LEAP server listening on http://localhost:${port}`);
});
