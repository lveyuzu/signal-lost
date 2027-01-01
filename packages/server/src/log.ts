import pino from "pino";

/** JSON logs in production (easy to ship to a log service), readable ones in development. */
export const log = pino({
  level: process.env.LOG_LEVEL ?? "info",
  ...(process.env.NODE_ENV === "production"
    ? {}
    : { transport: { target: "pino-pretty", options: { colorize: true, ignore: "pid,hostname" } } }),
});
