import { z } from "zod";

export const quizGenerateSchema = z.object({
  subjectId: z.string().min(1, "Subject is required").max(100),
  chapter: z.string().max(500).optional(),
  count: z.number().int().min(1).max(20).optional().default(5),
});

export type QuizGenerateRequest = z.infer<typeof quizGenerateSchema>;

export const quizSubmitSchema = z.object({
  quizId: z.string().uuid("Invalid quiz ID"),
  answers: z.array(z.object({
    questionId: z.string().uuid(),
    answer: z.string().max(10000),
  })).min(1, "At least one answer required").max(20).optional(),
});

export type QuizSubmitRequest = z.infer<typeof quizSubmitSchema>;

export const quizGradeSchema = z.object({
  questions: z.array(z.object({
    questionId: z.string().min(1),
    questionText: z.string().min(1),
    questionType: z.enum(["mcq", "short_answer", "essay", "calculation"]),
    correctAnswer: z.string().min(1),
    studentAnswer: z.string(),
    explanation: z.string().optional(),
    maxScore: z.number().min(0).optional(),
  })).min(1),
  subjectSlug: z.string().max(100).optional(),
});

export type QuizGradeRequest = z.infer<typeof quizGradeSchema>;
