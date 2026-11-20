import { memo } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { Marker, Plane, Row, Stack, Text, useTheme } from "@sylf/design-system";
import { formatSessionClock, type SessionStatus } from "@sylf/spaces";
import { useSessionReadout, useSessionState } from "../context";
import { PhaseLine } from "./PhaseLine";
import { useFocusPreferences } from "./preferences";
import { speakReadout } from "../session/SessionParts";
import { studyTitle } from "./study";
import { formatMinutes } from "../../spaces/home/format";

function phaseBadge(status: SessionStatus, timerPhase: string): { label: string; dot: boolean } {
  if (status === "finished") return { label: "Finished", dot: false };
  if (status === "paused") return { label: "Paused", dot: false };
  if (timerPhase === "short-break") return { label: "Short break", dot: true };
  if (timerPhase === "long-break") return { label: "Long break", dot: true };
  if (timerPhase === "rest") return { label: "Break", dot: true };
  return { label: status === "running" ? "Focusing" : "Ready", dot: status === "running" };
}

function formatClockDisplay(seconds: number, showSeconds: boolean, hideTime: boolean): string {
  if (hideTime) return "In session";
  if (showSeconds) return formatSessionClock(seconds);
  const mins = Math.max(0, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function placementContainerStyle(
  position: string,
  hasBackdrop: boolean,
  compactWidth: boolean
): Record<string, unknown> {
  const basePad = { paddingTop: 76, paddingBottom: compactWidth ? 128 : 96, paddingHorizontal: 20 };
  if (position === "upper") return { ...basePad, justifyContent: "flex-start", alignItems: "center", paddingTop: 88 };
  if (position === "lower") return { ...basePad, justifyContent: "flex-end", alignItems: "center", paddingBottom: compactWidth ? 136 : 108 };
  if (position === "top-left") return { ...basePad, justifyContent: "flex-start", alignItems: "flex-start", paddingTop: 88 };
  if (position === "top-right") return { ...basePad, justifyContent: "flex-start", alignItems: "flex-end", paddingTop: 88 };
  if (position === "bottom-left") return { ...basePad, justifyContent: "flex-end", alignItems: "flex-start", paddingBottom: compactWidth ? 136 : 108 };
  if (position === "bottom-right") return { ...basePad, justifyContent: "flex-end", alignItems: "flex-end", paddingBottom: compactWidth ? 136 : 108 };
  // "center" or "auto"
  return {
    ...basePad,
    justifyContent: position === "auto" && hasBackdrop ? "center" : "center",
    alignItems: "center",
  };
}

export const FocusClock = memo(function FocusClock({
  live = true,
  studiedTodaySeconds = 0,
  onScenicBackdrop = false,
}: {
  live?: boolean;
  studiedTodaySeconds?: number;
  onScenicBackdrop?: boolean;
}) {
  const { color, fonts, space, surface, type } = useTheme();
  const { width, height } = useWindowDimensions();
  const readout = useSessionReadout(live);
  const state = useSessionState();
  const { timer: timerPrefs } = useFocusPreferences();
  const { active, plan } = state;

  const badge = phaseBadge(readout.status, readout.phase);
  const clockStr = formatClockDisplay(readout.clock, timerPrefs.showSeconds, timerPrefs.hideTime);
  const sessionTitle = studyTitle(active, plan);
  const subjectName = active ? active.subject : plan?.subject ?? null;
  const objectives = active ? active.objectives ?? [] : state.pendingObjectives ?? [];
  const completedCount = objectives.filter((item) => item.done).length;
  const compactWidth = width < 640;

  const clockFontFamily =
    timerPrefs.font === "voice"
      ? fonts.voice.faces.regular
      : timerPrefs.font === "instrument"
      ? fonts.instrument.faces.regular
      : type.body.fontFamily;

  const titleFontFamily =
    timerPrefs.font === "voice" || timerPrefs.font === "instrument" ? fonts.voice.faces.regular : type.heading.fontFamily;

  const maxAvail = Math.min(width - 40, height - (compactWidth ? 230 : 210));
  const clampedScale = Math.max(0.75, Math.min(1.4, timerPrefs.scale));
  const useLightText = onScenicBackdrop || color.ink === "#ffffff" || color.ground.startsWith("#0") || color.ground.startsWith("#1");

  const metaBelow = (
    <Row gap="md" align="center" justify="center" wrap style={{ marginTop: space.xs }}>
      {timerPrefs.showStudiedToday && studiedTodaySeconds >= 60 ? (
        <Text
          variant="caption"
          tone="soft"
          style={onScenicBackdrop ? { color: "rgba(255,255,255,0.82)", textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 6 } : undefined}
        >
          Today: {formatMinutes(Math.round(studiedTodaySeconds / 60))}
        </Text>
      ) : null}
      {timerPrefs.showChecklistProgress && objectives.length > 0 ? (
        <Text
          variant="caption"
          tone="soft"
          style={onScenicBackdrop ? { color: "rgba(255,255,255,0.82)", textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 6 } : undefined}
        >
          Objectives: {completedCount}/{objectives.length}
        </Text>
      ) : null}
    </Row>
  );

  const placementStyle = placementContainerStyle(timerPrefs.position, onScenicBackdrop, compactWidth);
  const progressFraction = readout.fraction !== null ? Math.max(0, Math.min(1, readout.fraction)) : null;

  // 1. DIAL (ChatGPT's signature circular ring container)
  if (timerPrefs.style === "dial") {
    const diameter = Math.min(maxAvail, Math.round(288 * clampedScale));
    const radius = Math.max(80, diameter / 2 - 4);
    const circumference = 2 * Math.PI * radius;
    const strokeOffset = progressFraction !== null ? circumference * (1 - progressFraction) : circumference * 0.92;
    const digitSize = Math.max(30, Math.round(diameter * 0.195));

    return (
      <View pointerEvents="box-none" style={[{ flex: 1 }, placementStyle]}>
        <Stack align="center" gap="sm" accessible aria-label={speakReadout(readout)} role="timer">
          <View
            style={{
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              backgroundColor: onScenicBackdrop ? "rgba(18, 16, 28, 0.86)" : surface("float").backgroundColor,
              borderWidth: 1,
              borderColor: onScenicBackdrop ? "rgba(255, 255, 255, 0.14)" : color.lineStrong,
              alignItems: "center",
              justifyContent: "center",
              padding: Math.round(diameter * 0.12),
            }}
          >
            <Svg width={diameter} height={diameter} style={{ position: "absolute", top: 0, left: 0 }} pointerEvents="none">
              <Circle
                cx={diameter / 2}
                cy={diameter / 2}
                r={radius}
                stroke={onScenicBackdrop ? "rgba(255,255,255,0.12)" : color.line}
                strokeWidth={2.5}
                fill="none"
              />
              {timerPrefs.showPhaseBar ? (
                <Circle
                  cx={diameter / 2}
                  cy={diameter / 2}
                  r={radius}
                  stroke={color.accent.ink}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeDasharray={`${circumference} ${circumference}`}
                  strokeDashoffset={strokeOffset}
                  transform={`rotate(-90 ${diameter / 2} ${diameter / 2})`}
                  fill="none"
                />
              ) : null}
            </Svg>

            <Stack align="center" gap="xs">
              <Row gap="xs" align="center" justify="center">
                {badge.dot ? <Marker scale={0.9} color={color.accent.ink} /> : null}
                <Text
                  variant="caption"
                  tone="soft"
                  style={onScenicBackdrop ? { color: "rgba(255, 255, 255, 0.78)" } : undefined}
                >
                  {badge.label}
                </Text>
              </Row>

              <Text
                testID="environment-clock"
                numberOfLines={1}
                style={[
                  type.readoutXL,
                  {
                    fontFamily: clockFontFamily,
                    fontSize: timerPrefs.hideTime ? Math.round(digitSize * 0.42) : digitSize,
                    lineHeight: Math.round(digitSize * 1.15),
                    fontVariant: ["tabular-nums"],
                    color: onScenicBackdrop ? "#ffffff" : color.ink,
                    letterSpacing: timerPrefs.hideTime ? 0.2 : -1,
                  },
                ]}
              >
                {clockStr}
              </Text>

              {timerPrefs.showSubjectContext ? (
                <Stack align="center" gap="hair">
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: titleFontFamily,
                      fontSize: Math.max(15, Math.round(diameter * 0.072)),
                      color: onScenicBackdrop ? "rgba(255, 255, 255, 0.94)" : color.ink,
                      maxWidth: diameter * 0.78,
                      textAlign: "center",
                    }}
                  >
                    {sessionTitle}
                  </Text>
                  {subjectName && subjectName !== sessionTitle ? (
                    <Text
                      variant="caption"
                      tone="soft"
                      numberOfLines={1}
                      style={{
                        color: onScenicBackdrop ? "rgba(255, 255, 255, 0.72)" : color.inkSoft,
                        maxWidth: diameter * 0.72,
                      }}
                    >
                      {subjectName}
                    </Text>
                  ) : null}
                </Stack>
              ) : null}

              {timerPrefs.showPhaseBar ? <PhaseLine light={onScenicBackdrop} /> : null}
            </Stack>
          </View>
          {metaBelow}
        </Stack>
      </View>
    );
  }

  // 2. DIGITAL (Gemini's BEZELESS / containerless timer directly over the backdrop)
  if (timerPrefs.style === "digital") {
    const digitSize = Math.round((compactWidth ? 56 : 74) * clampedScale);
    const barWidth = Math.min(width - 48, Math.round(280 * clampedScale));
    const fgPrimary = onScenicBackdrop && useLightText ? "#ffffff" : color.ink;
    const fgSoft = onScenicBackdrop && useLightText ? "rgba(255, 255, 255, 0.8)" : color.inkSoft;
    const shadow = onScenicBackdrop
      ? Platform.select({
          web: { textShadowColor: "rgba(0, 0, 0, 0.48)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 10 },
          default: { textShadowColor: "rgba(0, 0, 0, 0.48)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
        })
      : undefined;

    return (
      <View pointerEvents="box-none" style={[{ flex: 1 }, placementStyle]} testID="focus-timer-digital">
        <Stack align="center" gap="sm" accessible aria-label={speakReadout(readout)} role="timer">
          <Row gap="xs" align="center" justify="center">
            {badge.dot ? <Marker scale={0.9} color={color.accent.ink} /> : null}
            <Text variant="caption" style={[{ letterSpacing: 2.4, textTransform: "uppercase", color: fgSoft }, shadow]}>
              {badge.label}
            </Text>
          </Row>

          <Text
            testID="environment-clock"
            numberOfLines={1}
            style={[
              {
                fontFamily: clockFontFamily,
                fontSize: timerPrefs.hideTime ? 24 : digitSize,
                lineHeight: Math.round((timerPrefs.hideTime ? 24 : digitSize) * 1.08),
                fontVariant: ["tabular-nums"],
                fontWeight: "600",
                color: fgPrimary,
                letterSpacing: timerPrefs.hideTime ? 0.3 : -1.5,
              },
              shadow,
            ]}
          >
            {clockStr}
          </Text>

          {timerPrefs.showSubjectContext ? (
            <Stack align="center" gap="hair">
              <Text
                variant="subheading"
                numberOfLines={1}
                style={[{ fontFamily: titleFontFamily, color: fgPrimary, textAlign: "center" }, shadow]}
              >
                {sessionTitle}
              </Text>
              {subjectName && subjectName !== sessionTitle ? (
                <Text variant="caption" style={[{ color: fgSoft }, shadow]} numberOfLines={1}>
                  {subjectName}
                </Text>
              ) : null}
            </Stack>
          ) : null}

          {timerPrefs.showPhaseBar ? (
            <View
              style={{
                width: barWidth,
                height: 4,
                borderRadius: 999,
                backgroundColor: onScenicBackdrop ? "rgba(255, 255, 255, 0.22)" : color.lineStrong,
                overflow: "hidden",
                marginTop: space.xs,
              }}
            >
              <View
                style={{
                  width: `${Math.round((progressFraction ?? 1) * 100)}%`,
                  height: "100%",
                  backgroundColor: color.accent.ink,
                }}
              />
            </View>
          ) : null}

          {timerPrefs.showPhaseBar ? <PhaseLine light={onScenicBackdrop && useLightText} /> : null}
          {metaBelow}
        </Stack>
      </View>
    );
  }

  // 3. NUMERALS (ChatGPT's editorial serif card container)
  if (timerPrefs.style === "numerals") {
    const digitSize = Math.round((compactWidth ? 48 : 64) * clampedScale);
    return (
      <View pointerEvents="box-none" style={[{ flex: 1 }, placementStyle]}>
        <Stack align="center" gap="sm" accessible aria-label={speakReadout(readout)} role="timer">
          <Plane
            level="float"
            radius="xl"
            style={{
              paddingHorizontal: compactWidth ? space.xl : 44,
              paddingVertical: space.xl,
              minWidth: Math.min(width - 40, Math.round(300 * clampedScale)),
              maxWidth: width - 32,
              alignItems: "center",
              gap: space.sm,
            }}
          >
            <Row gap="xs" align="center" justify="center">
              {badge.dot ? <Marker scale={0.9} color={color.accent.ink} /> : null}
              <Text variant="caption" tone="soft">{badge.label}</Text>
            </Row>

            <Text
              testID="environment-clock"
              numberOfLines={1}
              style={{
                fontFamily: timerPrefs.font === "system" ? clockFontFamily : fonts.voice.faces.regular,
                fontSize: timerPrefs.hideTime ? 22 : digitSize,
                lineHeight: Math.round((timerPrefs.hideTime ? 22 : digitSize) * 1.12),
                fontVariant: ["tabular-nums"],
                color: color.ink,
              }}
            >
              {clockStr}
            </Text>

            {timerPrefs.showSubjectContext ? (
              <Stack align="center" gap="hair">
                <Text variant="title" style={{ fontFamily: fonts.voice.faces.regular, textAlign: "center" }} numberOfLines={2}>
                  {sessionTitle}
                </Text>
                {subjectName && subjectName !== sessionTitle ? (
                  <Text variant="caption" tone="soft" numberOfLines={1}>
                    {subjectName}
                  </Text>
                ) : null}
              </Stack>
            ) : null}

            {timerPrefs.showPhaseBar ? (
              <Stack gap="xs" align="center" style={{ alignSelf: "stretch", marginTop: space.xs }}>
                {progressFraction !== null ? (
                  <View style={{ alignSelf: "stretch", height: 3, borderRadius: 999, backgroundColor: color.line, overflow: "hidden" }}>
                    <View style={{ width: `${Math.round(progressFraction * 100)}%`, height: "100%", backgroundColor: color.accent.ink }} />
                  </View>
                ) : null}
                <PhaseLine />
              </Stack>
            ) : null}
          </Plane>
          {metaBelow}
        </Stack>
      </View>
    );
  }

  // 4. COMPACT (ChatGPT's sleek compact horizontal capsule)
  return (
    <View pointerEvents="box-none" style={[{ flex: 1 }, placementStyle]}>
      <Stack align="center" gap="sm" accessible aria-label={speakReadout(readout)} role="timer">
        <Plane
          level="float"
          radius="xl"
          style={{
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
            maxWidth: width - 32,
            gap: space.md,
          }}
        >
          <Row gap="md" align="center" wrap>
            <Row gap="sm" align="center">
              {badge.dot ? <Marker scale={0.95} color={color.accent.ink} /> : null}
              <Text
                testID="environment-clock"
                numberOfLines={1}
                style={{
                  fontFamily: clockFontFamily,
                  fontSize: Math.round((timerPrefs.hideTime ? 16 : 26) * clampedScale),
                  fontVariant: ["tabular-nums"],
                  color: color.ink,
                  fontWeight: "600",
                }}
              >
                {clockStr}
              </Text>
            </Row>

            {timerPrefs.showSubjectContext ? (
              <Stack gap="hair" style={{ maxWidth: Math.min(260, width * 0.45) }}>
                <Text variant="small" numberOfLines={1} style={{ fontFamily: titleFontFamily }}>
                  {sessionTitle}
                </Text>
                <Text variant="caption" tone="soft" numberOfLines={1}>
                  {[badge.label, subjectName && subjectName !== sessionTitle ? subjectName : null].filter(Boolean).join(" · ")}
                </Text>
              </Stack>
            ) : (
              <Text variant="caption" tone="soft">{badge.label}</Text>
            )}
          </Row>

          {timerPrefs.showPhaseBar && progressFraction !== null ? (
            <View style={{ height: 2.5, borderRadius: 999, backgroundColor: color.line, overflow: "hidden" }}>
              <View style={{ width: `${Math.round(progressFraction * 100)}%`, height: "100%", backgroundColor: color.accent.ink }} />
            </View>
          ) : null}
        </Plane>
        {metaBelow}
      </Stack>
    </View>
  );
});
