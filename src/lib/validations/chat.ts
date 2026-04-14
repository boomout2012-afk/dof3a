import { z } from "zod";

export const chatRequestSchema = z.object({
  message: z.string().min(1, "Message is required").max(10000),
  subjectId: z.string().max(100).nullable().optional(),
  chatHistory: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
  })).max(50).optional(),
  sessionId: z.string().uuid().nullable().optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
