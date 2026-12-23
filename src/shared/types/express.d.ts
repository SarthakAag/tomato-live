
import type { Role } from "@prisma/client";

export {};

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: string;
        email: string;
        role: Role;
      };
    }
  }
}
