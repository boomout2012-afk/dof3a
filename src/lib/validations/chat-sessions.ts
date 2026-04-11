import { z } from "zod";

export const chatSessionCreateSchema = z.object({
  subjectId: z.string().max(100).optional(),
  title: z.string().max(200).optional(),
});

export type ChatSessionCreateRequest = z.infer<typeof chatSessionCreateSchema>;
