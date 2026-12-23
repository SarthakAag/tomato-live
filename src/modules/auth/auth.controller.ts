
import type { Request, Response } from "express";
import {
  registerCustomer,
  loginUser,
  AuthError
} from "./auth.service";
import {
  registerSchema,
  loginSchema
} from "./auth.schema";

export async function register(req: Request, res: Response) {
  const validation = registerSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      error: "Validation failed",
      details: validation.error.issues
    });
    return;
  }

  try {
    const result = await registerCustomer(validation.data);

    res.status(201).json({
      message: "Customer registered successfully",
      ...result
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        error: error.message
      });
      return;
    }

    res.status(500).json({
      error: "Registration failed"
    });
  }
}

export async function login(req: Request, res: Response) {
  const validation = loginSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      error: "Validation failed",
      details: validation.error.issues
    });
    return;
  }

  try {
    const result = await loginUser(validation.data);

    res.status(200).json({
      message: "Login successful",
      ...result
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        error: error.message
      });
      return;
    }

    res.status(500).json({
      error: "Login failed"
    });
  }
}

export function getMe(req: Request, res: Response) {
  res.status(200).json({
    user: req.authUser
  });
}
