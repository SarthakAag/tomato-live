
import { z } from "zod";

export const createOrderSchema = z.object({
  deliveryLat: z.number().min(-90).max(90),
  deliveryLng: z.number().min(-180).max(180),

  items: z.array(
    z.object({
      menuItemId: z.string().uuid(),
      quantity: z.number().int().min(1).max(20)
    })
  ).min(1).max(50)
}).superRefine((data, ctx) => {
  const ids = data.items.map(item => item.menuItemId);

  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({
      code: "custom",
      message: "Duplicate menu items are not allowed",
      path: ["items"]
    });
  }
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
