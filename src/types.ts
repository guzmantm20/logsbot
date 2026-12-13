export const LOG_TYPES = ["consult", "sell"] as const;
export const SEND_DIRECTIONS = ["request", "response"] as const;

export type LogType = (typeof LOG_TYPES)[number];
export type SendDirection = (typeof SEND_DIRECTIONS)[number];

export interface LogInput {
  userid: string;
  service: string;
  type: LogType;
  send: SendDirection;
  body: string;
}

export interface LogRow {
  id: number;
  userid: string;
  service: string;
  type: LogType;
  send: SendDirection;
  body: string;
  created_at: string;
}
