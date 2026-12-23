
import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import { askSupportController } from "./support.controller";

const router = Router();

router.use(authenticate);
router.use(authorize(Role.CUSTOMER));

router.post("/ask", askSupportController);

export default router;
