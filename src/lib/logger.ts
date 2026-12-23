import pino, { type DestinationStream, type LevelWithSilent } from "pino";

// Keys whose values must never reach the logs (checked at top level and one level deep).
const SECRET_KEYS = ["otp", "code", "accountNumber", "authorization", "cookie"];

function defaultLevel(): LevelWithSilent {
  if (process.env.NODE_ENV === "test") return "silent";
  if (process.env.NODE_ENV === "development") return "debug";
  return "info";
}

export function makeLogger(
  destination?: DestinationStream,
  level: LevelWithSilent = defaultLevel(),
) {
  return pino(
    {
      level,
      redact: SECRET_KEYS.flatMap((key) => [key, `*.${key}`]),
    },
    destination,
  );
}

export const logger = makeLogger();
