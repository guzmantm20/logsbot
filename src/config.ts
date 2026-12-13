export interface Config {
  port: number;
  host: string;
  dbPath: string;
  bodyLimit: string;
  apiKey: string;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Configuración inválida: falta ${name}`);
  }
  return value;
}

function port(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Configuración inválida: ${name} debe ser un puerto entre 1 y 65535`);
  }
  return value;
}

export function loadConfig(): Config {
  return {
    port: port("PORT", 3000),
    host: process.env.HOST || "127.0.0.1",
    dbPath: process.env.DB_PATH || "./data/logs.db",
    bodyLimit: process.env.BODY_LIMIT || "1mb",
    apiKey: required("API_KEY"),
  };
}
