import "dotenv/config";
import { redis } from "../src/lib/redis";
const key = `dev:otp:${process.argv[2].toLowerCase()}`;
for (let i = 0; i < 40; i++) {
  const c = await redis.getdel(key);
  if (c) { console.log(c); process.exit(0); }
  await new Promise((r) => setTimeout(r, 1000));
}
console.log("none"); process.exit(1);
