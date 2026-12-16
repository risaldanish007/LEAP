import type { NextFunction, Request, Response } from "express";

interface RateLimitEntry {
  count: number;
  resetsAt: number;
}

export function createRateLimiter(maxRequests = 60, windowMs = 60_000) {
  const requests = new Map<string, RateLimitEntry>();

  return (request: Request, response: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = request.ip ?? "unknown";
    const entry = requests.get(key);

    if (!entry || entry.resetsAt <= now) {
      requests.set(key, { count: 1, resetsAt: now + windowMs });
      next();
      return;
    }

    if (entry.count >= maxRequests) {
      response
        .status(429)
        .json({ error: "Too many requests. Please try again shortly." });
      return;
    }

    entry.count += 1;
    next();
  };
}
