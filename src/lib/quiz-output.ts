import { z } from "zod";

// Keep provider constraints small: bounded arrays of objects with optional
// fields can exceed Gemini's grammar limit. Cardinality and type-specific
// answer requirements are enforced below before privileged persistence.
export const quizOutputJsonSchema: Record<string, unknown> = {
  type: "array",
  items: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["mcq", "short_answer", "essay", "calculation"] },
      question: { type: "string" },
      topic: { type: "string" },
      options: {
        type: "object",
        properties: { A: { type: "string" }, B: { type: "string" }, C: { type: "string" }, D: { type: "string" } },
        required: ["A", "B", "C", "D"],
      },
      correctAnswer: { type: "string", enum: ["A", "B", "C", "D"], description: "The correct option for MCQ questions." },
      modelAnswer: { type: "string", description: "The complete reference answer for non-MCQ questions." },
      explanation: { type: "string" },
      steps: { type: "array", items: { type: "string" } },
      rubric: { type: "array", items: { type: "string" } },
      gradingRubric: { type: "string" },
    },
    required: ["type", "question", "explanation"],
  },
};

const nonempty = z.string().trim().min(1);
export const quizOutputSchema = z.array(z.object({
  type: z.enum(["mcq", "short_answer", "essay", "calculation"]),
  question: nonempty,
  topic: z.string().optional(),
  options: z.object({ A: nonempty, B: nonempty, C: nonempty, D: nonempty }).optional(),
  correctAnswer: z.enum(["A", "B", "C", "D"]).optional(),
  modelAnswer: nonempty.optional(),
  explanation: z.string(),
  steps: z.array(nonempty).optional(),
  rubric: z.array(nonempty).optional(),
  gradingRubric: z.string().optional(),
}).superRefine((question, context) => {
  if (question.type === "mcq" ? !question.options || !question.correctAnswer : !question.modelAnswer)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Missing answer for question type" });
})).min(1).max(20);
