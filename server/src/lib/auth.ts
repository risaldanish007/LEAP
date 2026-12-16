import type { NextFunction, Request, Response } from "express";
import { supabaseAdmin } from "./supabaseAdmin.js";

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const authorization = request.header("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    response.status(401).json({ error: "Sign in to continue." });
    return;
  }

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(match[1]);
    if (error || !data.user) {
      response
        .status(401)
        .json({ error: "Your session is invalid. Please sign in again." });
      return;
    }

    response.locals.userId = data.user.id;
    next();
  } catch {
    response
      .status(503)
      .json({ error: "Could not verify your session right now." });
  }
}
