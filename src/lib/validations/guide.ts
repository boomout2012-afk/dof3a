import { z } from "zod";

export const guideGenerateSchema = z.object({
  subjectId: z.string().min(1, "Subject is required").max(100),
  topic: z.string().min(1, "Topic is required").max(500),
  chapter: z.string().max(500).optional(),
});

export type GuideGenerateRequest = z.infer<typeof guideGenerateSchema>;
