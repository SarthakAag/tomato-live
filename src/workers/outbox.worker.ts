
import { prisma } from "../config/database";
import { enqueueDispatch } from "../modules/dispatch/dispatch.queue";

interface OutboxRecord {
  id: string;
  eventType: string;
  aggregateId: string;
}

const POLL_INTERVAL_MS = 1000;
const BATCH_SIZE = 50;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function processOutboxBatch(): Promise<number> {
  return prisma.$transaction(
    async (tx) => {
      const events = await tx.$queryRaw<OutboxRecord[]>`
        SELECT "id", "eventType", "aggregateId"
        FROM "OutboxEvent"
        WHERE "processed" = false
          AND "eventType" IN ('ORDER_READY', 'PAYMENT_SUCCEEDED')
        ORDER BY "createdAt" ASC
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      `;

      for (const event of events) {
        await enqueueDispatch(event.aggregateId, event.eventType);

        await tx.outboxEvent.update({
          where: { id: event.id },
          data: { processed: true }
        });
      }

      return events.length;
    },
    {
      maxWait: 5000,
      timeout: 15000
    }
  );
}

export async function startOutboxWorker(): Promise<
  () => Promise<void>
> {
  let stopped = false;

  console.log("Outbox worker started");

  const run = async (): Promise<void> => {
    while (!stopped) {
      try {
        const processed = await processOutboxBatch();

        if (processed > 0) {
          console.log(`Outbox events enqueued: ${processed}`);
        }
      } catch (error) {
        console.error("Outbox processing error:", error);
      }

      if (!stopped) {
        await sleep(POLL_INTERVAL_MS);
      }
    }

    console.log("Outbox worker stopped");
  };

  // Keep the polling promise so shutdown can await completion.
  const runPromise = run();

  return async (): Promise<void> => {
    if (stopped) {
      await runPromise;
      return;
    }

    stopped = true;
    await runPromise;
  };
}
