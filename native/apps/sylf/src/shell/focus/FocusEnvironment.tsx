import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { modes } from "@sylf/shared";
import {
  Button,
  Dialog,
  Icon,
  IconButton,
  Plane,
  Press,
  Row,
  Stack,
  Text,
  ThemeScope,
  Tooltip,
  resolveAxes,
  useAppearance,
  useNotice,
  useTheme,
} from "@sylf/design-system";
import { MAX_CREDITED_FOCUS_SECONDS, speakSessionClock, type EndedSession } from "@sylf/spaces";
import { useAuth, useSessionSync } from "../backend";
import { usePlatformAdapters, useSessionReadout, useSessionState, useStudySession } from "../context";
import { useStats } from "../live";
import { computeTodayTotal } from "../../spaces/home/focus/focusData";
import { BackdropCanvas } from "./BackdropCanvas";
import { playPhaseChime, primePhaseChime } from "./chimes";
import { Completion } from "./Completion";
import { focusEnvironment } from "./environment";
import { FocusClock } from "./FocusClock";
import { LabeledToggle } from "./LabeledToggle";
import { focusPreferencesStore, useFocusPreferences } from "./preferences";
import { BUILTIN_SCENE_MAP } from "./scenes/catalog";
import { ScreenDimmer } from "./ScreenDimmer";
import { AppearanceStudio } from "./studio/AppearanceStudio";
import { FocusToolsDock, type DockArea } from "./tools/FocusToolsDock";
import { FocusToolsLayer } from "./tools/FocusToolsLayer";
import { FOCUS_TOOLS, useToolActions } from "./tools/specs";
import { focusToolWindows, maxOpenWindows, useToolWindows, type ToolBounds } from "./tools/windows";
import { useFocusBackground } from "./useFocusBackground";
import { FocusAlertsBanner } from "./distraction/FocusAlertsBanner";
import { useFocusQuiet } from "./distraction/FocusQuietContext";
import { useDistractionTracker } from "./distraction/useDistractionTracker";

function useFullscreenController() {
  const adapters = usePlatformAdapters();
  const fsAdapter = adapters?.fullscreen;
  const [isFullscreen, setIsFullscreen] = useState(() => fsAdapter?.isFullscreen() ?? false);

  useEffect(() => {
    if (!fsAdapter) return;
    setIsFullscreen(fsAdapter.isFullscreen());
    return fsAdapter.subscribe(() => setIsFullscreen(fsAdapter.isFullscreen()));
  }, [fsAdapter]);

  const toggle = useCallback(() => {
    if (!fsAdapter?.supported) return;
    if (fsAdapter.isFullscreen()) void fsAdapter.exit();
    else void fsAdapter.enter();
  }, [fsAdapter]);

  return { supported: Boolean(fsAdapter?.supported), isFullscreen, toggle, exit: () => fsAdapter?.exit() };
}

function FocusTransportPill({
  onRequestEnd,
  onReveal,
  controlsHidden,
}: {
  onRequestEnd: () => void;
  onReveal: () => void;
  controlsHidden: boolean;
}) {
  const { color, space } = useTheme();
  const session = useStudySession();
  const state = useSessionState();
  const status = session.status();
  const active = state.active;
  const canBreak =
    status === "running" &&
    Boolean(active?.phase) &&
    active!.phase!.mode !== "custom" &&
    modes.takesBreaksOnDemand(active!.phase!.mode) &&
    active!.snapshot.phase === "focus";
  const onBreak = Boolean(active?.phase && !["focus", "done"].includes(active.snapshot.phase));

  if (controlsHidden) {
    return (
      <Plane
        level="float"
        radius="xl"
        style={{
          borderRadius: 999,
          borderWidth: 1,
          borderColor: color.lineStrong,
          paddingHorizontal: space.md,
          paddingVertical: space.xs,
        }}
      >
        <Press label="Show controls" testID="environment-show-controls" radius={999} onPress={onReveal} bodyStyle={{ flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: space.xs, height: 30 }}>
          <Icon name="chevronUp" size={14} color={color.inkSoft} />
          <Text variant="caption" tone="ink">Show controls</Text>
        </Press>
      </Plane>
    );
  }

  return (
    <Plane
      level="float"
      radius="xl"
      style={{
        borderRadius: 999,
        borderWidth: 1,
        borderColor: color.lineStrong,
        paddingHorizontal: space.sm,
        paddingVertical: space.xs + 2,
      }}
      testID="environment-transport"
    >
      <Row gap="xs" align="center" wrap>
        {status === "idle" ? (
          <Button
            title="Start focus"
            size="small"
            variant="emphasis"
            icon="play"
            testID="environment-start"
            onPress={() => {
              primePhaseChime();
              session.start();
            }}
          />
        ) : null}

        {status === "running" ? (
          <Button title="Pause" size="small" variant="ghost" icon="pause" testID="environment-pause" onPress={() => session.pause()} />
        ) : null}

        {status === "paused" ? (
          <Button title="Resume" size="small" variant="emphasis" icon="play" testID="environment-resume" onPress={() => session.resume()} />
        ) : null}

        {canBreak ? (
          <Button title="Break" size="small" variant="ghost" icon="pause" testID="environment-break" onPress={() => session.takeBreak()} />
        ) : null}

        {onBreak ? (
          <Button title="End break" size="small" variant="ghost" icon="play" testID="environment-end-break" onPress={() => session.endBreak()} />
        ) : null}

        {status === "running" || status === "paused" ? (
          <Button title="End" size="small" variant="ghost" icon="stop" testID="environment-end" onPress={onRequestEnd} />
        ) : null}

        {status === "finished" ? (
          <>
            <Button title="Finish" size="small" variant="emphasis" icon="check" testID="environment-finish" onPress={onRequestEnd} />
            <Button title="Keep going" size="small" variant="ghost" icon="play" testID="environment-keep-going" onPress={() => session.keepGoing()} />
          </>
        ) : null}
      </Row>
    </Plane>
  );
}

/** Isolated 1 Hz readout leaf so FocusEnvironmentInner never re-renders every second during active sessions. */
const EnvironmentClockReadout = memo(function EnvironmentClockReadout({
  onScenicBackdrop,
}: {
  onScenicBackdrop: boolean;
}) {
  const readout = useSessionReadout(true);
  const state = useSessionState();
  const stats = useStats();
  const studiedTodaySeconds = computeTodayTotal(stats, readout, state.active?.questId);
  return <FocusClock live studiedTodaySeconds={studiedTodaySeconds} onScenicBackdrop={onScenicBackdrop} />;
});

/** The studio panel's width plus its gap, which windows and the dock make room for while it is open. */
const STUDIO_ROOM = 404;
/** Tool windows float in wide windows; narrower ones show one tool at a time in a sheet. */
const FLOATING_MIN_WIDTH = 900;

/** Keeps the screen on while studying in a browser or the desktop app, where expo-keep-awake does not reach. */
function useWebWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof navigator === "undefined") return;
    const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (!wakeLock) return;
    let sentinel: { release(): Promise<void> } | null = null;
    let active = true;
    const acquire = () => {
      if (!active || document.visibilityState !== "visible") return;
      void wakeLock
        .request("screen")
        .then((lock) => {
          if (active) sentinel = lock;
          else void lock.release().catch(() => undefined);
        })
        .catch(() => undefined);
    };
    acquire();
    // The browser drops the lock whenever the page is hidden; take it again on return.
    document.addEventListener("visibilitychange", acquire);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release().catch(() => undefined);
    };
  }, [enabled]);
}

function FocusEnvironmentInner() {
  const { color, space } = useTheme();
  // Once this has painted over the Space, the Space can sleep beneath it (see SpacesShell). An effect, not a layout
  // effect, so the Space is never hidden before the environment is on screen.
  useEffect(() => {
    focusEnvironment.setCovering(true);
    return () => focusEnvironment.setCovering(false);
  }, []);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const session = useStudySession();
  const state = useSessionState();
  const { userId } = useAuth();
  const sync = useSessionSync();
  const notice = useNotice();
  const prefs = useFocusPreferences();
  const { media } = useFocusBackground();
  const fullscreen = useFullscreenController();
  const { quietMode, setQuietMode } = useFocusQuiet();

  const [studioOpen, setStudioOpen] = useState(false);
  const toolWindows = useToolWindows();
  const [manualHide, setManualHide] = useState(false);
  const [zenIdleHidden, setZenIdleHidden] = useState(false);
  const [askingEnd, setAskingEnd] = useState(false);
  const [completeQuestOnEnd, setCompleteQuestOnEnd] = useState(false);
  const [completed, setCompleted] = useState<EndedSession | null>(null);

  const zenTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastPhaseRef = useRef<string | null>(state.active?.snapshot.phase ?? null);

  // Sync quiet mode default when entering Focus Space.
  useEffect(() => {
    setQuietMode(prefs.distraction.quietModeDefault);
    return () => setQuietMode(false);
  }, [prefs.distraction.quietModeDefault, setQuietMode]);

  useWebWakeLock(prefs.distraction.keepAwake);

  // Keep screen awake on native if enabled.
  useEffect(() => {
    if (!prefs.distraction.keepAwake || Platform.OS === "web") return;
    let active = true;
    void import("expo-keep-awake")
      .then((mod) => {
        if (active) return mod.activateKeepAwakeAsync?.("focus-space");
      })
      .catch(() => undefined);
    return () => {
      active = false;
      void import("expo-keep-awake")
        .then((mod) => mod.deactivateKeepAwake?.("focus-space"))
        .catch(() => undefined);
    };
  }, [prefs.distraction.keepAwake]);

  // Chime gently when active timer phase transitions.
  useEffect(() => {
    const nextPhase = state.active?.snapshot.phase ?? null;
    const prevPhase = lastPhaseRef.current;
    lastPhaseRef.current = nextPhase;
    if (!prevPhase || !nextPhase || prevPhase === nextPhase) return;
    if (!prefs.distraction.breakChime) return;
    if (nextPhase === "done") playPhaseChime("done");
    else if (nextPhase === "focus") playPhaseChime("focus");
    else playPhaseChime("break");
  }, [prefs.distraction.breakChime, state.active?.snapshot.phase]);

  const { welcomeBackCount, dismissWelcomeBack } = useDistractionTracker(session, {
    enabled: state.active !== null && completed === null,
    thresholdSec: prefs.distraction.awayThresholdSec,
  });

  const floating = width >= FLOATING_MIN_WIDTH;
  const studioRoom = studioOpen && floating ? STUDIO_ROOM : 0;
  const toolsShowing = toolWindows.windows.some((w) => !w.minimized);
  const toolBounds = useMemo<ToolBounds>(
    () => ({
      left: insets.left + space.lg,
      top: insets.top + space.lg + 52,
      right: width - insets.right - space.lg - studioRoom,
      bottom: height - insets.bottom - space.lg - 60,
    }),
    [height, insets.bottom, insets.left, insets.right, insets.top, space.lg, studioRoom, width]
  );
  const dockArea = useMemo<DockArea>(
    () => ({
      left: insets.left + space.sm,
      top: insets.top + space.sm,
      right: width - insets.right - space.sm - studioRoom,
      bottom: height - insets.bottom - space.sm,
      // Home is the bottom-right corner; narrow windows lift it clear of the transport bar in the middle.
      homeInset: { right: space.lg - space.sm, bottom: (width < 720 ? 76 : space.lg) - space.sm },
    }),
    [height, insets.bottom, insets.left, insets.right, insets.top, space.lg, space.sm, studioRoom, width]
  );
  const windowLimit = maxOpenWindows(width, prefs.toolbar.multiWindow);
  const toolActions = useToolActions(toolBounds, windowLimit);

  const modalBusy = studioOpen || toolsShowing || askingEnd || completed !== null;

  const pokeZen = useCallback(() => {
    setZenIdleHidden(false);
    if (zenTimerRef.current !== undefined) {
      clearTimeout(zenTimerRef.current);
      zenTimerRef.current = undefined;
    }
    if (!prefs.timer.zenAutoHide || modalBusy || state.active?.snapshot.isPaused) return;
    zenTimerRef.current = setTimeout(() => {
      setZenIdleHidden(true);
    }, prefs.timer.zenDelaySec * 1000);
  }, [modalBusy, prefs.timer.zenAutoHide, prefs.timer.zenDelaySec, state.active?.snapshot.isPaused]);

  useEffect(() => {
    pokeZen();
    return () => {
      if (zenTimerRef.current !== undefined) clearTimeout(zenTimerRef.current);
    };
  }, [pokeZen]);

  // A moving pointer fires up to 120 times a second. Restarting the idle timer once a second is as good and far
  // cheaper; while the controls are hidden every move still brings them straight back. The event's own time stamp
  // spaces them, so this keeps no clock.
  const lastPointerPoke = useRef(Number.NEGATIVE_INFINITY);
  const pokeZenFromPointer = useCallback((event: { timeStamp: number }) => {
    if (!zenIdleHidden && event.timeStamp - lastPointerPoke.current < 1000) return;
    lastPointerPoke.current = event.timeStamp;
    pokeZen();
  }, [pokeZen, zenIdleHidden]);

  // Keyboard shortcuts on web: Space toggles pause/resume when no input is focused; Escape closes active overlays.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      pokeZen();
      const target = event.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.altKey && !event.metaKey && !event.ctrlKey && !completed && !askingEnd) {
        const tool = FOCUS_TOOLS.find((spec) => event.code === `Digit${spec.key}`);
        if (tool) {
          event.preventDefault();
          toolActions.toggle(tool.id);
          return;
        }
        if (event.code === "KeyD") {
          event.preventDefault();
          focusPreferencesStore.setComfort({ dimScreen: !focusPreferencesStore.state().comfort.dimScreen });
          return;
        }
      }
      if (event.key === "Escape") {
        if (askingEnd) { setAskingEnd(false); return; }
        const front = focusToolWindows.state().focused;
        if (front) { toolActions.close(front); return; }
        if (studioOpen) { setStudioOpen(false); return; }
        if (manualHide || zenIdleHidden) { setManualHide(false); setZenIdleHidden(false); return; }
        if (fullscreen.isFullscreen) { void fullscreen.exit(); return; }
      }
      if (!inInput && event.code === "Space" && !completed && !askingEnd) {
        event.preventDefault();
        if (!session.pause()) session.resume();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [askingEnd, completed, fullscreen, manualHide, pokeZen, session, studioOpen, toolActions, zenIdleHidden]);

  const controlsHidden = (manualHide || zenIdleHidden) && !modalBusy;
  const chromeVisible = !controlsHidden;

  const isScenic = media.kind !== "classic";

  const performEnd = () => {
    const active = state.active;
    const ended = session.end({ completeQuest: Boolean(active?.questId && completeQuestOnEnd) });
    setAskingEnd(false);
    setCompleteQuestOnEnd(false);
    if (!ended) return;
    setCompleted(ended);
    const recorded = active?.ownerId != null && active.ownerId === userId;
    const time = speakSessionClock(ended.focusSeconds);
    if (ended.focusSeconds >= MAX_CREDITED_FOCUS_SECONDS) {
      notice(`Session ended (${time}). Capped at the maximum 12h session credit.`);
    } else if (!recorded && ended.focusSeconds > 0) {
      notice(`Session ended. ${time} kept on this device.`);
    }
  };

  const handleEndPress = () => {
    if (session.status() === "finished") {
      setCompleteQuestOnEnd(Boolean(state.active?.questId));
      performEnd();
    } else {
      setCompleteQuestOnEnd(Boolean(state.active?.questId));
      setAskingEnd(true);
    }
  };

  const topRightOffset = insets.right + space.lg + studioRoom;

  return (
    <View
      testID="focus-environment"
      onPointerMove={Platform.OS === "web" ? pokeZenFromPointer : undefined}
      onTouchStart={pokeZen}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 }}
    >
      <BackdropCanvas media={media} />

      {chromeVisible && !completed ? (
        <View
          style={{
            position: "absolute",
            top: insets.top + space.lg,
            left: insets.left + space.lg,
            zIndex: 26,
            flexDirection: "row",
            alignItems: "center",
            gap: space.xs,
          }}
        >
          <Plane level="float" radius="xl" style={{ borderRadius: 999, borderWidth: 1, borderColor: color.lineStrong }}>
            <Press
              label="Leave Focus Space"
              testID="environment-leave"
              radius={999}
              onPress={() => {
                if (fullscreen.isFullscreen) void fullscreen.exit();
                focusEnvironment.close();
              }}
              bodyStyle={{
                flexDirection: "row",
                alignItems: "center",
                gap: space.xs,
                paddingHorizontal: space.md,
                height: 36,
              }}
            >
              <Icon name="chevronLeft" size={16} color={color.ink} />
              <Text variant="label">Focus Space</Text>
            </Press>
          </Plane>

          {quietMode ? (
            <Plane level="float" radius="xl" style={{ borderRadius: 999, borderWidth: 1, borderColor: color.lineStrong }}>
              <Press
                label="Quiet mode active, press to allow notices"
                radius={999}
                onPress={() => {
                  setQuietMode(false);
                  focusPreferencesStore.setDistraction({ quietModeDefault: false });
                }}
                bodyStyle={{ paddingHorizontal: space.sm, height: 30, justifyContent: "center" }}
              >
                <Text variant="caption" tone="accent">Quiet</Text>
              </Press>
            </Plane>
          ) : null}
        </View>
      ) : null}

      {chromeVisible && !completed ? (
        <View
          style={{
            position: "absolute",
            top: insets.top + space.lg,
            right: topRightOffset,
            zIndex: 31,
          }}
        >
          <Plane level="float" radius="xl" style={{ borderRadius: 999, borderWidth: 1, borderColor: color.lineStrong, paddingHorizontal: space.xs, paddingVertical: 2 }}>
            <Row gap="hair" align="center">
              <Tooltip text="Appearance Studio">
                {(tip) => (
                  <IconButton
                    icon="palette"
                    size="small"
                    bare
                    active={studioOpen}
                    label="Appearance Studio"
                    testID="environment-studio"
                    onHover={tip.onHover}
                    onFocusChange={tip.onFocusChange}
                    onLongPress={tip.onLongPress}
                    onPress={() => setStudioOpen((v) => !v)}
                  />
                )}
              </Tooltip>
              <Tooltip text="Hide controls">
                {(tip) => (
                  <IconButton
                    icon="eye"
                    size="small"
                    bare
                    label="Hide controls"
                    testID="environment-hide-chrome"
                    onHover={tip.onHover}
                    onFocusChange={tip.onFocusChange}
                    onLongPress={tip.onLongPress}
                    onPress={() => {
                      setStudioOpen(false);
                      setManualHide(true);
                    }}
                  />
                )}
              </Tooltip>
              {fullscreen.supported ? (
                <Tooltip text={fullscreen.isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
                  {(tip) => (
                    <IconButton
                      icon={fullscreen.isFullscreen ? "collapse" : "expand"}
                      size="small"
                      bare
                      active={fullscreen.isFullscreen}
                      label={fullscreen.isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                      testID="environment-fullscreen"
                      onHover={tip.onHover}
                      onFocusChange={tip.onFocusChange}
                      onLongPress={tip.onLongPress}
                      onPress={fullscreen.toggle}
                    />
                  )}
                </Tooltip>
              ) : null}
            </Row>
          </Plane>
        </View>
      ) : null}

      <FocusAlertsBanner
        offline={sync.offline}
        syncError={sync.error}
        welcomeBackCount={welcomeBackCount}
        onDismissWelcomeBack={dismissWelcomeBack}
      />

      {completed ? (
        <Completion
          initial={completed}
          onAnother={() => {
            setCompleted(null);
            session.start();
          }}
          onDone={() => {
            setCompleted(null);
            if (fullscreen.isFullscreen) void fullscreen.exit();
            focusEnvironment.close();
          }}
        />
      ) : (
        <>
          <EnvironmentClockReadout onScenicBackdrop={isScenic} />

          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 0,
              right: studioRoom,
              bottom: insets.bottom + space.lg,
              alignItems: "center",
              zIndex: 24,
            }}
          >
            <FocusTransportPill
              onRequestEnd={handleEndPress}
              onReveal={() => {
                setManualHide(false);
                pokeZen();
              }}
              controlsHidden={controlsHidden}
            />
          </View>

          <FocusToolsLayer floating={floating} bounds={toolBounds} actions={toolActions} />

          <FocusToolsDock
            visible={chromeVisible && prefs.timer.showToolRail}
            area={dockArea}
            actions={toolActions}
            capacity={maxOpenWindows(width, true)}
            quietMode={quietMode}
            onQuietModeChange={(quiet) => {
              setQuietMode(quiet);
              focusPreferencesStore.setDistraction({ quietModeDefault: quiet });
            }}
            onHideControls={() => {
              setStudioOpen(false);
              setManualHide(true);
            }}
          />
        </>
      )}

      <AppearanceStudio open={studioOpen} onClose={() => setStudioOpen(false)} />

      <Dialog
        open={askingEnd}
        onClose={() => setAskingEnd(false)}
        title="End this session?"
        message={
          state.active?.ownerId != null && state.active.ownerId === userId
            ? `${speakSessionClock(session.readout().focusSeconds)} so far. It goes on your study record when you end it.`
            : `${speakSessionClock(session.readout().focusSeconds)} tracked on this device. It is not saved to your study record yet.`
        }
        actions={[
          { label: "Keep studying", onPress: () => setAskingEnd(false) },
          { label: "End session", variant: "critical", onPress: performEnd },
        ]}
      >
        {state.active?.questId ? (
          <Stack style={{ marginTop: space.sm }}>
            <LabeledToggle
              label="Mark quest completed"
              hint="Awards quest XP & Sylph when the session settles"
              value={completeQuestOnEnd}
              onChange={setCompleteQuestOnEnd}
            />
          </Stack>
        ) : null}
      </Dialog>

      <ScreenDimmer />
    </View>
  );
}

export default function FocusEnvironment() {
  const { mode: appMode } = useTheme();
  const { preference } = useAppearance();
  const prefs = useFocusPreferences();
  const axes = useMemo(() => resolveAxes(preference), [preference]);

  const isScenicDark = useMemo(() => {
    if (prefs.backdrop.source === "classic") return false;
    if (prefs.backdrop.source === "scene" && typeof prefs.backdrop.id === "string") {
      return BUILTIN_SCENE_MAP.get(prefs.backdrop.id as never)?.polarity === "dark";
    }
    return true;
  }, [prefs.backdrop.id, prefs.backdrop.source]);

  const effectiveMode =
    prefs.vibe.themeOverride !== "app" ? prefs.vibe.themeOverride : isScenicDark ? "dark" : undefined;

  // Always keep a single ThemeScope wrapper so switching between scenic and classic never remounts FocusEnvironmentInner.
  return (
    <ThemeScope axes={axes} mode={effectiveMode ?? appMode}>
      <FocusEnvironmentInner />
    </ThemeScope>
  );
}
