CREATE UNIQUE INDEX "Assignment_one_active_per_order"
ON "Assignment" ("orderId")
WHERE "active" = true;

CREATE UNIQUE INDEX "RiderOffer_one_pending_per_order"
ON "RiderOffer" ("orderId")
WHERE "status" = 'PENDING';