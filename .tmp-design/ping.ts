import "dotenv/config";
import { redis } from "../src/lib/redis";
import { db } from "../src/lib/db";
try { console.log("redis", await redis.ping()); } catch (e) { console.log("redis error", (e as Error).message); }
try { console.log("db users", await db.user.count()); } catch (e) { console.log("db error", String((e as Error).message).split("\n").slice(-4).join(" | "), (e as {code?:string}).code); }
process.exit(0);
