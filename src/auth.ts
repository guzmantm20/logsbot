import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "./errors.js";

function safeEqual(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function requireApiKey(apiKey: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const provided = req.header("x-api-key");
    if (!provided || !safeEqual(apiKey, provided)) {
      next(new AppError(401, "UNAUTHORIZED", "API key inválida o ausente"));
      return;
    }
    next();
  };
}
