// Sends each scan-test sheet to the sheet reader and writes a side-by-side report against the answer key.
// Usage: MENDPACE_API=http://localhost:8787 TEST_TOKEN=... node test/run-key.mjs [sheet ids...]
// Pages come from test/sheets (rendered from the printed PDF); swap in real phone photos with the same names.
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const api = process.env.MENDPACE_API ?? "http://localhost:8787";
const token = process.env.TEST_TOKEN;
if (!token) throw new Error("Set TEST_TOKEN");
const key = JSON.parse(fs.readFileSync(path.join(here, "answer-key.json"), "utf8"));
const only = process.argv.slice(2);
const outDir = path.join(here, "results");
fs.mkdirSync(outDir, { recursive: true });

function describe(ex) {
  const dose = [
    ex.sets && `${ex.sets} sets`,
    ex.reps && `${ex.reps} reps`,
    ex.holdSeconds && `hold ${ex.holdSeconds} s`,
    ex.durationSeconds && `${ex.durationSeconds / 60} min`,
    ex.timesPerDay && `${ex.timesPerDay}× a day`,
    ex.days && ex.days.join("/"),
    ex.everyOtherDay && "every other day",
    ex.side && `side: ${ex.side}`,
  ].filter(Boolean);
  return `${ex.status === "unchanged" ? "" : `[${ex.status}] `}${ex.sheetName} → ${ex.libraryId ?? "NOT IN LIBRARY"}: ${dose.join(", ")}`;
}

const report = [`# Sheet reader vs answer key (${new Date().toISOString().slice(0, 16)} UTC)\n`];
for (const sheet of key) {
  if (only.length && !only.includes(sheet.id)) continue;
  const images = sheet.files.map((f) => ({
    mediaType: "image/jpeg",
    data: fs.readFileSync(path.join(here, "sheets", f)).toString("base64"),
  }));
  const started = Date.now();
  const res = await fetch(`${api}/v1/read-sheet`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ images }),
  });
  const body = await res.json();
  const secs = ((Date.now() - started) / 1000).toFixed(0);
  fs.writeFileSync(path.join(outDir, `${sheet.id}.json`), JSON.stringify(body, null, 1) + "\n");
  console.log(`${sheet.id} ${res.status} ${secs}s`);

  report.push(`## ${sheet.id}. ${sheet.title}\n_${sheet.purpose}_ (${secs} s)\n`);
  report.push("**Expected**\n" + sheet.expected.map((e) => `- ${e}`).join("\n") + `\n\n${sheet.note}\n`);
  if (!res.ok) {
    report.push(`**Got** error ${res.status}: ${body.message}\n`);
    continue;
  }
  const got = [
    body.kind === "not_a_plan" ? `- Not a plan: ${body.reason}` : null,
    ...body.exercises.map((e) => `- ${describe(e)}`),
    ...body.questions.map((q) => `- QUESTION: ${q.question} (${q.options.join(" / ")})`),
    ...body.safetyNotes.map((n) => `- SAFETY: ${n}`),
    ...body.otherNotes.map((n) => `- NOTE: ${n}`),
    body.totalPages ? `- Page ${body.page} of ${body.totalPages}` : null,
  ].filter(Boolean);
  report.push("**Got**\n" + got.join("\n") + "\n");
}
fs.writeFileSync(path.join(outDir, "report.md"), report.join("\n"));
console.log(`Report: ${path.join(outDir, "report.md")}`);
