import { Router } from "express";
import type { LogDatabase } from "../db.js";
import { validateLogPayload, validateDateRangeQuery } from "../validation.js";

export function createLogsRouter(db: LogDatabase): Router {
  const router = Router();

  router.post("/", (req, res, next) => {
    try {
      const input = validateLogPayload(req.body);
      const id = db.insert(input);
      res.status(201).json({ id });
    } catch (error) {
      next(error);
    }
  });

  router.get("/", (req, res, next) => {
    try {
      const range = validateDateRangeQuery(req.query as Record<string, unknown>);
      const rows = db.listRange(range.from, range.to);
      res.status(200).json({ count: rows.length, data: rows });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
