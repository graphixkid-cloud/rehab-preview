// The session, as in the test build: before you begin (with a pain check), then each exercise with its demo and
// instructions read aloud, then a timeline that counts reps and holds aloud by itself, then a pain check and a celebration.
// Pain rule for the test build (not yet signed off by a PT): 7 or more out of 10 means rest and tell your PT.
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Demo } from "@/components/demo";
import {
  Body,
  Bullet,
  Button,
  Card,
  Heading,
  Notice,
  Title,
  Text,
} from "@/components/ui";
import { useLibrary, type LibraryExercise } from "@/lib/library";
import {
  countsAloud,
  cueFor,
  ENCOURAGE,
  segsOf,
  sessionMinutes,
  VO,
  type Seg,
} from "@/lib/pacing";
import {
  doseLabel,
  dueOn,
  sessionExercises,
  sessionsPerDay,
  todayKey,
  type PlanExercise,
} from "@/lib/plan";
import { sessionsToday, useStore } from "@/lib/store";
import { hush, say, setVoiceOn, warmUp } from "@/lib/voice";
import { radius, space, usePalette } from "@/theme";

const PAIN_STOP = 7;

type Phase = "intro" | "stop" | "prep" | "run" | "painAfter" | "done";

function PainScale({
  value,
  onPick,
}: {
  value: number | null;
  onPick(n: number): void;
}) {
  const c = usePalette();
  return (
    <View style={styles.scale}>
      {Array.from({ length: 11 }, (_, n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={`Pain ${n} out of 10`}
          accessibilityState={{ checked: value === n }}
          onPress={() => onPick(n)}
          style={[
            styles.dot,
            {
              backgroundColor:
                value === n
                  ? n >= PAIN_STOP
                    ? c.bad
                    : c.accent
                  : c.surfaceAlt,
            },
          ]}
        >
          <Text
            style={{
              color: value === n ? c.onAccent : c.text,
              fontWeight: "600",
              fontSize: 17,
            }}
          >
            {n}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const nameOf = (e: PlanExercise, ex?: LibraryExercise) =>
  ex?.name ?? e.sheetName;

function prepLines(
  e: PlanExercise,
  ex: LibraryExercise | undefined,
  prevName: string | null,
) {
  const dose = doseLabel(e) || e.doseAsWritten;
  return [
    prevName ? `${prevName} done. Well done. Next:` : null,
    `${nameOf(e, ex)}.`,
    ex ? `${ex.position}.` : null,
    ex?.setup,
    ex
      ? ex.steps.join(" ")
      : "Your sheet doesn't describe this one. Do it the way your P T showed you, or skip it.",
    `${dose}.`,
    "Tap I'm ready when you are set.",
  ];
}

export default function SessionPlayer() {
  useKeepAwake();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const lib = useLibrary();
  const store = useStore();
  const { plan, prefs, logSession, logs } = store;

  const all = useMemo(() => (plan ? dueOn(plan) : []), [plan]);
  const total = sessionsPerDay(all);
  const slot = Math.min(sessionsToday(logs), total - 1);
  const list = useMemo(
    () => sessionExercises(all, slot, total),
    [all, slot, total],
  );
  const timelines = useMemo(
    () => list.map((e) => segsOf(e, prefs.pace)),
    [list, prefs.pace],
  );

  const [phase, setPhase] = useState<Phase>("intro");
  const [painBefore, setPainBefore] = useState<number | null>(null);
  const [painAfter, setPainAfter] = useState<number | null>(null);
  const [i, setI] = useState(0); // exercise
  const [k, setK] = useState(0); // segment
  const [left, setLeft] = useState(0);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);

  useEffect(() => {
    setVoiceOn(prefs.voice);
    warmUp();
    return () => hush();
  }, [prefs.voice]);

  const cur = list[i];
  const ex = cur ? lib?.[cur.libraryId ?? ""] : undefined;
  const segs = timelines[i] ?? [];
  const seg: Seg | undefined = segs[k];
  const lift = !!seg && segs.some((s) => s.kind === "hold");
  const hasHold = !!cur?.holdSeconds;

  function enterSeg(n: number) {
    const s = segs[n];
    setK(n);
    setLeft(s.dur);
    const cue = cueFor(s, cur.libraryId, hasHold);
    // A word of encouragement between sets.
    if (s.kind === "rest")
      cue.unshift(ENCOURAGE[(i + s.set) % ENCOURAGE.length]);
    if (cue.length) say(cue);
  }

  function prep(n: number, prevName: string | null) {
    setI(n);
    setK(0);
    setPaused(false);
    setPhase("prep");
    const e = list[n];
    say(prepLines(e, lib?.[e.libraryId ?? ""], prevName));
  }

  function finishExercise(wasDone: boolean) {
    const name = nameOf(cur, ex);
    if (wasDone) setDone((d) => [...d, cur.key]);
    else setSkipped((d) => [...d, cur.key]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (i + 1 < list.length) prep(i + 1, wasDone ? name : null);
    else {
      setPhase("painAfter");
      say(
        wasDone
          ? ["That was the last one. Well done."]
          : ["Every exercise done. Well done."],
      );
    }
  }

  // One tick a second while a segment is playing.
  const tick = useEffectEvent(() => {
    if (!seg) return;
    const next = left - 1;
    if (next > 0) {
      setLeft(next);
      const how = countsAloud(seg, lift);
      if (how === "down") say(String(next));
      if (how === "up") say(String(seg.dur - next));
      return;
    }
    if (k + 1 < segs.length) enterSeg(k + 1);
    else finishExercise(true);
  });

  const running = phase === "run" && !paused && !!seg && seg.kind !== "free";
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick(), 1000);
    return () => clearInterval(id);
  }, [running]);

  function start() {
    if (painBefore != null && painBefore >= PAIN_STOP) return setPhase("stop");
    prep(0, null);
  }

  function ready() {
    setPhase("run");
    enterSeg(0);
  }

  function close() {
    if (phase === "done" || phase === "stop" || phase === "intro") {
      hush();
      return router.back();
    }
    setPaused(true);
    hush();
    Alert.alert(
      "End this session?",
      "What you've done so far won't be saved.",
      [
        {
          text: "Keep going",
          style: "cancel",
          onPress: () => setPaused(false),
        },
        {
          text: "End session",
          style: "destructive",
          onPress: () => {
            hush();
            router.back();
          },
        },
      ],
    );
  }

  async function finish() {
    await logSession({
      date: todayKey(),
      at: new Date().toISOString(),
      done: done.length,
      skipped: skipped.length,
      painBefore,
      painAfter,
    });
    setPhase("done");
    say(["Session complete."]);
  }

  let body: React.ReactNode;

  if (phase === "intro") {
    const positions: string[] = [];
    for (const e of list) {
      const p = lib?.[e.libraryId ?? ""]?.position;
      if (p && positions.at(-1) !== p) positions.push(p);
    }
    body = (
      <>
        <View>
          <Body muted style={{ fontWeight: "600" }}>
            Session {slot + 1} of {total}
            {prefs.times[slot] ? ` · ${prefs.times[slot]}` : ""}
          </Body>
          <Title>Before you begin</Title>
        </View>
        <Card>
          <Body style={{ fontWeight: "600" }}>How’s the pain right now?</Body>
          <Body muted>0 is no pain, 10 is the worst you can imagine.</Body>
          <PainScale value={painBefore} onPick={setPainBefore} />
        </Card>
        <View style={{ gap: space.sm }}>
          <Body style={{ fontWeight: "600" }}>
            {list.length} exercises, about {sessionMinutes(timelines)} minutes
          </Body>
          <Body muted>
            {list.map((e) => nameOf(e, lib?.[e.libraryId ?? ""])).join(", ")}.
          </Body>
          {positions.length ? (
            <>
              <Body style={{ fontWeight: "600" }}>Where you’ll be</Body>
              <Body muted>
                {positions.join(", then ")}. A bed or a firm sofa is fine.
              </Body>
            </>
          ) : null}
          <Body style={{ fontWeight: "600" }}>How it works</Body>
          <Body muted>
            Each exercise starts with a short video and its instructions. Then{" "}
            {prefs.voice
              ? "a voice counts each rep, so you can put the phone down"
              : "the app counts and times each rep on screen"}
            . Tap Pause any time.
          </Body>
        </View>
        <View style={{ flex: 1 }} />
        <Button title="Start" disabled={painBefore == null} onPress={start} />
      </>
    );
  } else if (phase === "stop") {
    body = (
      <>
        <Title>Rest today</Title>
        <Notice title="Your pain is high" kind="bad">
          {`With pain at ${painBefore} out of 10, skip this session and let your physical therapist know. If the pain is sudden or severe, call your doctor.`}
        </Notice>
        <View style={{ flex: 1 }} />
        <Button title="Close" onPress={() => router.back()} />
      </>
    );
  } else if ((phase === "prep" || phase === "run") && cur) {
    const dose = doseLabel(cur) || cur.doseAsWritten;
    const header = (
      <>
        <Body muted>
          Exercise {i + 1} of {list.length}
        </Body>
        <Demo exercise={ex} height={phase === "prep" ? 220 : 260} />
        <Title style={{ fontSize: 26 }}>{nameOf(cur, ex)}</Title>
        <Body muted>{dose}</Body>
      </>
    );
    if (phase === "prep") {
      body = (
        <>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}
            showsVerticalScrollIndicator={false}
          >
            {header}
            <Card>
              {ex ? (
                <>
                  <Body style={{ fontWeight: "600" }}>{ex.position}</Body>
                  <Body muted>{ex.setup}</Body>
                  {ex.steps.map((s, n) => (
                    <Bullet key={s} marker={`${n + 1}.`}>
                      {s}
                    </Bullet>
                  ))}
                </>
              ) : (
                <Body>
                  Your sheet doesn’t describe this one. Do it the way your PT
                  showed you, or skip it. On your sheet: “{cur.doseAsWritten}”
                </Body>
              )}
              {cur.notes ? <Body muted>{cur.notes}</Body> : null}
            </Card>
          </ScrollView>
          <Button title="I’m ready" onPress={ready} />
          <View style={styles.row}>
            <Button
              title="Hear it again"
              kind="plain"
              style={{ flex: 1 }}
              onPress={() => say(prepLines(cur, ex, null))}
            />
            <Button
              title="Skip"
              kind="plain"
              style={{ flex: 1 }}
              onPress={() => finishExercise(false)}
            />
          </View>
        </>
      );
    } else if (seg) {
      const label =
        seg.kind === "ready"
          ? "Get ready"
          : seg.kind === "rest"
            ? "Rest"
            : seg.kind === "switch"
              ? "Switch sides"
              : seg.kind === "timed"
                ? "Keep going"
                : seg.kind === "free"
                  ? "Your sheet says"
                  : seg.kind === "hold" || (seg.kind === "act" && hasHold)
                    ? `Hold · rep ${seg.rep} of ${seg.reps}`
                    : seg.kind === "act"
                      ? (cur.libraryId && VO[cur.libraryId]
                          ? VO[cur.libraryId][0]
                          : "Rep") + ` · ${seg.rep} of ${seg.reps}`
                      : cur.libraryId && VO[cur.libraryId]
                        ? VO[cur.libraryId][1]
                        : hasHold
                          ? "Relax"
                          : `Rep ${seg.rep} of ${seg.reps}`;
      const extra = [
        seg.sets > 1 ? `Set ${seg.set} of ${seg.sets}` : null,
        seg.side ? (seg.side === 1 ? "Operated side" : "Other side") : null,
      ]
        .filter(Boolean)
        .join(" · ");
      const timeLeft =
        seg.kind === "timed"
          ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
          : String(left);
      body = (
        <>
          {header}
          <View style={{ flex: 1 }} />
          <View
            style={{ alignItems: "center", gap: space.xs }}
            accessibilityLiveRegion="polite"
          >
            <Heading>{label}</Heading>
            {seg.kind === "free" ? (
              <Body style={{ textAlign: "center" }}>{cur.doseAsWritten}</Body>
            ) : (
              <Text
                style={[
                  styles.big,
                  {
                    color:
                      seg.kind === "rest" || seg.kind === "ready"
                        ? c.accent
                        : c.text,
                  },
                ]}
              >
                {timeLeft}
              </Text>
            )}
            {extra ? <Body muted>{extra}</Body> : null}
          </View>
          {seg.kind === "free" ? (
            <Button title="Done" onPress={() => finishExercise(true)} />
          ) : (
            <Button
              title={paused ? "Resume" : "Pause"}
              kind="secondary"
              onPress={() => {
                if (!paused) hush();
                setPaused((p) => !p);
              }}
            />
          )}
          <View style={styles.row}>
            {seg.kind === "rest" ||
            seg.kind === "ready" ||
            seg.kind === "switch" ? (
              <Button
                title="Skip wait"
                kind="plain"
                style={{ flex: 1 }}
                onPress={() => enterSeg(k + 1)}
              />
            ) : null}
            <Button
              title="Skip exercise"
              kind="plain"
              style={{ flex: 1 }}
              onPress={() => finishExercise(false)}
            />
          </View>
        </>
      );
    }
  } else if (phase === "painAfter") {
    body = (
      <>
        <Title>How’s your pain now?</Title>
        <PainScale value={painAfter} onPick={setPainAfter} />
        {painAfter != null && painAfter >= PAIN_STOP ? (
          <Notice title="Let your PT know" kind="bad">
            {`Pain at ${painAfter} out of 10 after exercising is more than expected. Rest, and tell your physical therapist before your next session.`}
          </Notice>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button title="Finish" disabled={painAfter == null} onPress={finish} />
      </>
    );
  } else {
    const streakDays = new Set([...logs.map((l) => l.date), todayKey()]).size;
    body = (
      <>
        <View
          style={{ alignItems: "center", gap: space.md, marginTop: space.xl }}
        >
          <Text style={{ fontSize: 64 }} accessibilityElementsHidden>
            🎉
          </Text>
          <Title style={{ textAlign: "center" }}>
            {prefs.accountAsked
              ? `Session ${slot + 1} done`
              : "First session done"}
          </Title>
          <Body style={{ textAlign: "center" }}>
            {done.length} of {list.length} exercises
            {skipped.length ? `, ${skipped.length} skipped` : ""}.
          </Body>
          {painBefore != null && painAfter != null ? (
            <Body muted style={{ textAlign: "center" }}>
              Pain {painBefore} before, {painAfter} after.
            </Body>
          ) : null}
          <Body muted style={{ textAlign: "center" }}>
            {streakDays === 1
              ? "Your first day of recovery work."
              : `You’ve exercised on ${streakDays} days.`}
          </Body>
        </View>
        <View style={{ flex: 1 }} />
        {prefs.accountAsked ? (
          <Button title="Back to today" onPress={() => router.back()} />
        ) : (
          <Button
            title="Continue"
            onPress={() => router.replace("/save-plan")}
          />
        )}
      </>
    );
  }

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: c.canvas,
          paddingTop: insets.top + space.sm,
          paddingBottom: insets.bottom + space.sm,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close session"
        onPress={close}
        style={styles.close}
        hitSlop={12}
      >
        <Text style={{ color: c.accent, fontSize: 17, fontWeight: "600" }}>
          {phase === "done" ? "Done" : "Close"}
        </Text>
      </Pressable>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.md, gap: space.md },
  close: { alignSelf: "flex-end", paddingVertical: space.xs },
  scale: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  dot: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  big: { fontSize: 80, fontWeight: "700", fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: space.sm },
});
