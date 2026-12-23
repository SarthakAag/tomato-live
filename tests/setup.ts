
import { prisma } from "../src/config/database";
import { redis } from "../src/config/redis";
import { closeTrackingGateway } from "../src/modules/tracking/tracking.gateway";

afterAll(async () => {
  await closeTrackingGateway();
  await prisma.$disconnect();
  redis.disconnect();
});
