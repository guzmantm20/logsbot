import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { requireApiKey } from "./auth.js";
import type { Config } from "./config.js";
import type { LogDatabase } from "./db.js";
import { AppError } from "./errors.js";
import { createLogsRouter } from "./routes/logs.js";

export function createApp(config: Config, db: LogDatabase): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(requireApiKey(config.apiKey));
  app.use(express.json({ limit: config.bodyLimit }));
  app.use("/api/logs", createLogsRouter(db));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Ruta no encontrada" } });
  });

  // Express 5 delega automáticamente los errores asíncronos; los rechazos del body-parser llegan aquí.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, details: err.details },
      });
      return;
    }

    const bodyError = err as { type?: string };
    if (bodyError?.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "INVALID_JSON", message: "JSON malformado" } });
      return;
    }
    if (bodyError?.type === "entity.too.large") {
      res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Payload demasiado grande" } });
      return;
    }

    console.error("Error interno:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Error interno" } });
  });

  return app;
}
