import Redis from "ioredis";
import { env } from "@/env";

// lazyConnect: nothing connects until first command, so pages that don't use Redis never wait on it.
const globalForRedis = globalThis as unknown as { redis?: Redis };

export const redis =
  globalForRedis.redis ?? new Redis(env.REDIS_URL, { lazyConnect: true });

if (env.NODE_ENV !== "production") globalForRedis.redis = redis;
