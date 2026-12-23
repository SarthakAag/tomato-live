
import "dotenv/config";

import { prisma } from "../config/database";
import { redis } from "../config/redis";
import { startOutboxWorker } from "./outbox.worker";
import { startDispatchWorker } from "../modules/dispatch/dispatch.worker";

const startWorkers = async (): Promise<void> => {
  let stopOutboxWorker: (() => Promise<void>) | undefined;
  let dispatchWorker:
    | ReturnType<typeof startDispatchWorker>
    | undefined;

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`${signal} received. Shutting down workers...`);

    let shutdownFailed = false;

    // Stop polling and wait for any current outbox batch.
    if (stopOutboxWorker) {
      try {
        await stopOutboxWorker();
      } catch (error) {
        shutdownFailed = true;
        console.error("Outbox worker shutdown error:", error);
      }
    }

    // Wait for active BullMQ jobs to finish.
    if (dispatchWorker) {
      try {
        await dispatchWorker.close();
        console.log("Dispatch worker closed");
      } catch (error) {
        shutdownFailed = true;
        console.error("Dispatch worker shutdown error:", error);
      }
    }

    // Close database connection.
    try {
      await prisma.$disconnect();
      console.log("Worker PostgreSQL connection closed");
    } catch (error) {
      shutdownFailed = true;
      console.error("PostgreSQL shutdown error:", error);
    }

    // Close the main Redis connection.
    try {
      if (redis.status !== "end") {
        await redis.quit();
      }
      console.log("Worker Redis connection closed");
    } catch (error) {
      shutdownFailed = true;
      console.error("Redis shutdown error:", error);
      redis.disconnect();
    }

    console.log(
      shutdownFailed
        ? "Workers shut down with errors"
        : "Workers shut down successfully"
    );

    process.exitCode = shutdownFailed ? 1 : 0;
  };

  try {
    await prisma.$connect();
    console.log("Worker PostgreSQL connection established");

    await redis.ping();
    console.log("Worker Redis connection established");

    stopOutboxWorker = await startOutboxWorker();
    dispatchWorker = startDispatchWorker();

    console.log("Tomato Live background workers are running");

    process.on("SIGINT", () => {
      void shutdown("SIGINT");
    });

    process.on("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("Failed to start Tomato Live workers:", error);

    await shutdown("STARTUP_ERROR");
    process.exitCode = 1;
  }
};

void startWorkers();
