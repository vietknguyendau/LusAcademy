import { z } from "zod";
import { locales } from "@/i18n/config";
import { toE164 } from "@/lib/phone";

/** Shared by the invite form (client) and the server action (server re-validates). */
export const inviteSchema = z.object({
  fullName: z.string().trim().min(1, "inviteForm.nameRequired").max(120),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === "" || toE164(v) !== null, "inviteForm.invalidPhone"),
  role: z.enum(["employee", "manager", "owner"]),
  locale: z.enum(locales),
  locationIds: z.array(z.uuid()),
  jobRoleIds: z.array(z.uuid()),
}).refine((v) => v.role === "owner" || v.locationIds.length > 0, {
  path: ["locationIds"],
  message: "inviteForm.locationRequired",
});

export type InviteInput = z.infer<typeof inviteSchema>;
