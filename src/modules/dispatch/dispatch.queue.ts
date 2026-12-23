
import { dispatchQueue } from "../../config/queue";

export async function enqueueDispatch(
  orderId: string,
  reason: string
): Promise<void> {
  await dispatchQueue.add(
    "dispatch-order",
    { orderId, reason },
    {
      jobId: `dispatch-${orderId}-${reason}-${Date.now()}`,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 1000
      }
    }
  );
}

export async function enqueueOfferTimeout(
  offerId: string
): Promise<void> {
  await dispatchQueue.add(
    "expire-offer",
    { offerId },
    {
      jobId: `offer-timeout-${offerId}`,
      delay: 120_000,
      attempts: 3
    }
  );
}
