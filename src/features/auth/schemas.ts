import { z } from "zod";

export const loginSchema = z
  .object({
    email: z.email("Enter a valid email address.").max(254),
    password: z.string().min(1, "Password is required.").max(128),
  })
  .strict();

export const totpCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter a 6-digit verification code."),
  })
  .strict();

export const backupCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(6, "Enter a valid backup code.")
      .max(32, "Enter a valid backup code."),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(128),
    newPassword: z
      .string()
      .min(12, "Password must be at least 12 characters.")
      .max(128, "Password must be at most 128 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password.").max(128),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "New password must differ from your current password.",
    path: ["newPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type TotpCodeInput = z.infer<typeof totpCodeSchema>;
export type BackupCodeInput = z.infer<typeof backupCodeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
