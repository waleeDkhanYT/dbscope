import { z } from "zod";

export const createUserSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required.").max(100),
    email: z.email("Enter a valid email address.").max(254),
    dailyIntrospectionLimit: z.number().int().min(1).max(1000).optional(),
  })
  .strict();

export const userActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("suspend"),
      targetUserId: z.string().min(1).max(128),
      confirmEmail: z.email().max(254),
      reason: z.string().trim().max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("unsuspend"),
      targetUserId: z.string().min(1).max(128),
    })
    .strict(),
  z
    .object({
      action: z.literal("delete"),
      targetUserId: z.string().min(1).max(128),
      confirmEmail: z.email().max(254),
    })
    .strict(),
  z
    .object({
      action: z.literal("reset_password"),
      targetUserId: z.string().min(1).max(128),
      confirmEmail: z.email().max(254),
    })
    .strict(),
  z
    .object({
      action: z.literal("revoke_sessions"),
      targetUserId: z.string().min(1).max(128),
    })
    .strict(),
  z
    .object({
      action: z.literal("set_quota"),
      targetUserId: z.string().min(1).max(128),
      dailyIntrospectionLimit: z.number().int().min(1).max(1000),
    })
    .strict(),
  z
    .object({
      action: z.literal("update_user"),
      targetUserId: z.string().min(1).max(128),
      name: z.string().trim().min(1, "Name is required.").max(100),
      dailyIntrospectionLimit: z.number().int().min(1).max(1000),
    })
    .strict(),
  z
    .object({
      action: z.literal("reset_2fa"),
      targetUserId: z.string().min(1).max(128),
      confirmEmail: z.email().max(254),
    })
    .strict(),
]);

export const controlsActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("set_kill_switch"),
      enabled: z.boolean(),
    })
    .strict(),
  z
    .object({
      action: z.literal("add_blocked_host"),
      hostname: z
        .string()
        .trim()
        .min(3)
        .max(253)
        .refine((v) => !/[\s/\\@]/.test(v), "Enter a bare hostname only."),
    })
    .strict(),
  z
    .object({
      action: z.literal("remove_blocked_host"),
      hostHash: z.string().regex(/^[0-9a-f]{32}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("set_default_quota"),
      limit: z.number().int().min(1).max(1000),
    })
    .strict(),
]);

export const revokeOwnSessionSchema = z
  .object({
    sessionId: z.string().min(1).max(128),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UserActionInput = z.infer<typeof userActionSchema>;
export type ControlsActionInput = z.infer<typeof controlsActionSchema>;
export type RevokeOwnSessionInput = z.infer<typeof revokeOwnSessionSchema>;
