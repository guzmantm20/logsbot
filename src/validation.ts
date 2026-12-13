import { AppError } from "./errors.js";
import { LOG_TYPES, SEND_DIRECTIONS, type LogInput, type LogType, type SendDirection } from "./types.js";

interface FieldError {
  field: string;
  message: string;
}

function isLogType(value: unknown): value is LogType {
  return typeof value === "string" && (LOG_TYPES as readonly string[]).includes(value);
}

function isSendDirection(value: unknown): value is SendDirection {
  return typeof value === "string" && (SEND_DIRECTIONS as readonly string[]).includes(value);
}

export function validateLogPayload(body: unknown): LogInput {
  if (typeof body !== "object" || body === null) {
    throw new AppError(400, "VALIDATION_ERROR", "Payload inválido", [
      { field: "payload", message: "debe ser un objeto" },
    ]);
  }

  const record = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  if (typeof record.userid !== "string" || record.userid.trim() === "") {
    errors.push({ field: "userid", message: "debe ser un string no vacío" });
  }
  if (typeof record.service !== "string" || record.service.trim() === "") {
    errors.push({ field: "service", message: "debe ser un string no vacío" });
  }
  if (!isLogType(record.type)) {
    errors.push({ field: "type", message: `debe ser uno de: ${LOG_TYPES.join(", ")}` });
  }
  if (!isSendDirection(record.send)) {
    errors.push({ field: "send", message: `debe ser uno de: ${SEND_DIRECTIONS.join(", ")}` });
  }
  if (typeof record.body !== "string") {
    errors.push({ field: "body", message: "debe ser un string" });
  }

  if (errors.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Payload inválido", errors);
  }

  return {
    userid: record.userid as string,
    service: record.service as string,
    type: record.type as LogType,
    send: record.send as SendDirection,
    body: record.body as string,
  };
}

export interface DateRange {
  from: string | null;
  to: string | null;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRealDate(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (match === null) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function singleDateParam(query: Record<string, unknown>, name: string): string | null {
  const value = query[name];
  if (value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    throw new AppError(400, "VALIDATION_ERROR", "Parámetros de consulta inválidos", [
      { field: name, message: "no puede repetirse" },
    ]);
  }
  if (typeof value !== "string" || !isRealDate(value)) {
    throw new AppError(400, "VALIDATION_ERROR", "Parámetros de consulta inválidos", [
      { field: name, message: "debe ser una fecha válida con formato YYYY-MM-DD" },
    ]);
  }
  return value;
}

export function validateDateRangeQuery(query: Record<string, unknown>): DateRange {
  const from = singleDateParam(query, "from");
  const to = singleDateParam(query, "to");

  if (from === null && to === null) {
    throw new AppError(400, "VALIDATION_ERROR", "Parámetros de consulta inválidos", [
      { field: "query", message: "se requiere al menos un parámetro: from o to" },
    ]);
  }

  if (from !== null && to !== null && from > to) {
    throw new AppError(400, "VALIDATION_ERROR", "Parámetros de consulta inválidos", [
      { field: "query", message: "from no puede ser mayor que to" },
    ]);
  }

  return { from, to };
}
