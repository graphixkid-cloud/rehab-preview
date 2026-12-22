// Reads photographed home-exercise sheets into a structured plan with Claude.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import library from "./library.json";

const Weekday = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);

export const SheetExercise = z.object({
  sheetName: z.string().describe("The exercise name exactly as the sheet writes it"),
  libraryId: z
    .string()
    .nullable()
    .describe("id from the exercise library when it is clearly the same exercise, else null"),
  side: z.enum(["left", "right", "both", "each"]).nullable(),
  reps: z.number().nullable(),
  sets: z.number().nullable(),
  holdSeconds: z.number().nullable(),
  durationSeconds: z.number().nullable().describe("For timed exercises such as 10 minutes on the bike"),
  timesPerDay: z.number().nullable(),
  days: z.array(Weekday).nullable().describe("Only when the sheet gives specific weekdays"),
  everyOtherDay: z.boolean(),
  doseAsWritten: z.string().describe("The dose text as the PT wrote it, including handwritten changes"),
  status: z.enum(["unchanged", "new", "changed", "removed"]).describe("Against handwritten edits on this sheet"),
  notes: z
    .string()
    .nullable()
    .describe("Only extra instructions the PT wrote for this exercise, word for word (e.g. \"keep knee straight\"). Never your own remarks about reading the photo, matching, or defaults; null when the PT wrote none"),
});

export const SheetResult = z.object({
  kind: z.enum(["plan", "not_a_plan", "unreadable"]),
  reason: z.string().nullable().describe("When not_a_plan: what the paper is. When unreadable: what is wrong with the photo (glare, blur, too dark, cut off), in one plain sentence"),
  patientName: z.string().nullable(),
  clinicName: z.string().nullable().describe("The clinic or practice name printed on the sheet"),
  therapistName: z.string().nullable().describe("The physical therapist's name and credentials as written, e.g. Dana Ruiz, PT, DPT"),
  page: z.number().nullable(),
  totalPages: z.number().nullable(),
  exercises: z.array(SheetExercise),
  questions: z
    .array(
      z.object({
        exerciseIndex: z.number().nullable(),
        field: z
          .enum(["side", "reps", "sets", "holdSeconds", "durationSeconds", "timesPerDay", "other"])
          .describe("Which value of the exercise the answer fills in. Use other when it isn't one of these"),
        appliesTo: z
          .array(z.number())
          .nullable()
          .describe("For a question about several exercises: the indexes of exactly the exercises it is about (e.g. only the one-leg exercises for a which-leg question). Null when exerciseIndex is set"),
        question: z.string(),
        options: z.array(z.string()),
      }),
    )
    .describe("Ask instead of guessing when a mark is ambiguous"),
  safetyNotes: z.array(z.string()).describe("Precautions and limits: pain limits, lifting limits, movements to avoid, when to stop and call"),
  aftercareNotes: z
    .array(z.string())
    .describe("What to do after each session, word for word, e.g. ice 15 minutes, elevate the leg. Not in safetyNotes too"),
  otherNotes: z.array(z.string()).describe("Instructions that are not exercises, e.g. walk 10 minutes"),
});
export type SheetResult = z.infer<typeof SheetResult>;

const LIBRARY_TEXT = library
  .map((e) => `${e.id} | ${e.name} | ${e.area} | ${e.position} | also: ${e.aliases.join("; ")}`)
  .join("\n");

const SYSTEM = `You read photographs of physical therapy home exercise sheets for MendPace, an app that guides patients through their prescribed exercises.

Return only what the sheet says. Patients follow this plan, so never invent, merge or swap exercises.

Rules:
- If the photo is too blurred, dark, glared or cut off to read the exercises and numbers reliably, set kind to unreadable, say what is wrong in reason, and return no exercises. Never guess numbers from an unreadable photo.
- If the paper is not a home exercise program (a letter, bill, appointment card), set kind to not_a_plan, give the reason, and return no exercises.
- Match each exercise to the library below only when it is clearly the same movement in the same position. Clinic names, abbreviations and the "also" names count. If nothing fits, set libraryId to null and keep the PT's wording. Two exercises that differ in position (for example supine hip abduction and side-lying hip abduction) are different exercises.
- On checklists or menus, include only the exercises the PT ticked or circled.
- Handwritten edits win over the printed text. Crossed-out values are replaced; struck-through exercises have status removed. Mark exercises added by hand as new and edited ones as changed.
- "3 x 10" or "3 × 10" means 3 sets of 10 reps. A hold written in minutes is minutes: convert to seconds.
- Apply plan-wide instructions ("all 2x a day", "LEFT leg") to every exercise they cover, unless an exercise says otherwise.
- Ignore blank rows.
- When a mark is ambiguous (two values circled, unreadable number, "as tolerated", a missing frequency with no plan-wide default), leave that field null and add a question with the likely options. Do not guess. Set field to the value the answer fills in. Options for number questions are plain numbers with a unit ("10 seconds", "15 reps"). Don't add an "ask my therapist" option; the app adds its own. For a side question about several exercises, list in appliesTo only the exercises done on one side (never two-leg moves like mini squats or a stationary bike). Exercises that use both legs or arms at once or alternate sides (ankle pumps, mini squats, sit to stand, wall sits, bridges, the bike, marching, pelvic tilts, cane or pulley shoulder work) always get side "both"; never ask which side for them. Times in questions and options always carry a unit ("30 seconds", "1 minute"); never offer a range as one option.
- A side in the diagnosis or header (for example "R total knee replacement", "L shoulder") is the plan-wide side for exercises done on one side. Use it and do not ask which side.
- Note "Page 1 of 2" style markers in page and totalPages.
- Keep safety instructions word for word in safetyNotes, and after-session care in aftercareNotes. Icing or elevating after exercise is always aftercare, never a safety note.
- Everything you return is shown to the patient as the PT's own words. Never put your reading remarks, confidence, or reasoning in notes or any other field.

Exercise library (id | name | body area | position | other names):
${LIBRARY_TEXT}`;

export type SheetImage = { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string };

export async function readSheet(apiKey: string, images: SheetImage[]): Promise<SheetResult> {
  const client = new Anthropic({ apiKey });
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(SheetResult) },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          ...images.map((img) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
          })),
          {
            type: "text",
            text:
              images.length > 1
                ? `These ${images.length} photos are pages of one sheet, in the order taken. Read them together.`
                : "Read this sheet.",
          },
        ],
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new SheetError("refused", "Claude declined to read this photo.");
  if (response.stop_reason === "max_tokens") throw new SheetError("too_long", "The sheet was too long to read in one go.");
  if (!response.parsed_output) throw new SheetError("unreadable", "The reply could not be read.");
  return response.parsed_output;
}

export class SheetError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
