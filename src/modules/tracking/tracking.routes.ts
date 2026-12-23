
import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import { trackOrderController } from "./tracking.controller";

const router = Router();

router.use(authenticate);
router.use(authorize(Role.CUSTOMER));

router.get("/:id/track", trackOrderController);

export default router;
