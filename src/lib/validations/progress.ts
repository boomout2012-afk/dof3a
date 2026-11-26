import { z } from "zod";

export const progressPostSchema = z.object({
  activityType: z.enum(["chat", "quiz", "guide"]),
  subjectId: z.string().max(100).optional(),
  title: z.string().max(500).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type ProgressPostRequest = z.infer<typeof progressPostSchema>;
