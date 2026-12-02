// A dashed branch from one card to the next: only across and down (`routeConnector`). Long dashes with short gaps, so a branch reads as a
// line over the dot grid rather than more dots (owner, Stage 6). Each straight run is a thin strip of its own,
// never one SVG across the world (a full-window SVG rasterizes to about 50 MB on Android: DotGrid, Phase 5). While Sylvie is working on
// a row, its dashes slide along the branch towards the card she is writing, moved by a transform on the UI thread; with reduced motion
// they stand still.
import { memo, useEffect, useState } from "react";
import { AppState, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Line } from "react-native-svg";
import { useTheme } from "@sylf/design-system";
import type { Rect } from "@sylf/spaces";
import { routeConnector, type BranchWeight, type Run } from "./connectors";

/** One dash and the gap after it. The strip slides by exactly this much, so the loop is seamless. */
const PERIOD = 11;
/** The gap a reader sees between dashes, whatever the line's weight (a round cap adds half the width at each end of a dash). */
const GAP = 3.5;
const THICK = 4;
const SLIDE_MS = 560;

/** A trunk is drawn heavier than a branch, and a twig (to a step's pages) lighter, as a tree's limbs are. */
const STROKE: Record<BranchWeight, { width: number; opacity: number }> = { trunk: { width: 2.6, opacity: 1 }, branch: { width: 2.2, opacity: 0.9 }, twig: { width: 1.7, opacity: 0.7 } };

const RunStrip = memo(function RunStrip({ run, active, weight }: { run: Run; active: boolean; weight: BranchWeight }) {
  const { color, motion } = useTheme();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  const moving = active && foreground && !motion.reduced && motion.amount > 0;
  const shift = useSharedValue(0);
  useEffect(() => {
    if (moving) { shift.value = 0; shift.value = withRepeat(withTiming(1, { duration: SLIDE_MS, easing: Easing.linear }), -1, false); }
    else { cancelAnimation(shift); shift.value = 0; }
    return () => cancelAnimation(shift);
  }, [moving, shift]);
  const direction = run.backwards ? -1 : 1;
  const vertical = run.vertical;
  const slide = useAnimatedStyle(() => (vertical ? { transform: [{ translateY: shift.value * PERIOD * direction }] } : { transform: [{ translateX: shift.value * PERIOD * direction }] }));
  const length = run.length + PERIOD * 2;
  const stroke = active ? color.accent.mote : color.lineStrong;
  return (
    <View pointerEvents="none" testID={active ? "sylvie-branch-active" : "sylvie-branch"} style={{ position: "absolute", left: vertical ? run.x - THICK / 2 : run.x, top: vertical ? run.y : run.y - THICK / 2, width: vertical ? THICK : run.length, height: vertical ? run.length : THICK, overflow: "hidden" }}>
      <Animated.View style={[{ position: "absolute", left: vertical ? 0 : -PERIOD, top: vertical ? -PERIOD : 0, width: vertical ? THICK : length, height: vertical ? length : THICK }, slide]}>
        <Svg width={vertical ? THICK : length} height={vertical ? length : THICK}>
          <Line x1={vertical ? THICK / 2 : 0} y1={vertical ? 0 : THICK / 2} x2={vertical ? THICK / 2 : length} y2={vertical ? length : THICK / 2} stroke={stroke} strokeOpacity={STROKE[weight].opacity} strokeWidth={STROKE[weight].width} strokeDasharray={`${PERIOD - GAP - STROKE[weight].width} ${GAP + STROKE[weight].width}`} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
});

export const Connector = memo(function Connector({ from, to, active, seed, weight = "branch" }: { from: Rect; to: Rect; active: boolean; seed?: string; weight?: BranchWeight }) {
  const route = routeConnector(from, to, seed);
  return <>{route.map((run, index) => <RunStrip key={index} run={run} active={active} weight={weight} />)}</>;
});
