// Every interactive surface is a Press. It owns hover, press, keyboard focus, disabled and busy state for touch, stylus,
// mouse, trackpad and keyboard, so individual controls only describe how they look.
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { Platform, Pressable, StyleSheet, View, type AccessibilityRole, type GestureResponderEvent, type Insets, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useInputFormat, useTheme } from "../theme/context";
import { fade, move } from "../runtime/motion";
import { focusImpliesKeyboard } from "../runtime/input-listeners";
import { setInputMode, useInputMode } from "../runtime/input";
import { GlassHover, GlassTouch, type PointerTrack, type TouchPoint } from "./GlassLight";
import type { ViewHandle } from "./Layout";

export interface PressProps extends Omit<PressableProps, "children" | "style" | "disabled" | "role"> {
  ref?: Ref<ViewHandle>;
  children?: ReactNode;
  label?: string;
  hint?: string;
  role?: AccessibilityRole | "tab" | "menuitem" | "option" | "radio" | "checkbox" | "switch";
  disabled?: boolean;
  busy?: boolean;
  selected?: boolean;
  checked?: boolean;
  expanded?: boolean;
  /** "surface" tints on hover and press. "sink" also moves the control. "none" leaves all drawing to the child. */
  feedback?: "surface" | "sink" | "none";
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** Styles for the layer that moves when pressed, usually where backgrounds and padding belong. */
  bodyStyle?: StyleProp<ViewStyle>;
  /** Hit area can exceed the drawing. Touch targets never fall below 44 pt. */
  minHit?: number;
  height?: number;
  onHover?: (hovering: boolean) => void;
  onFocusChange?: (focused: boolean) => void;
}

const webPointer = Platform.select<ViewStyle>({ web: { cursor: "pointer", outlineStyle: "none", userSelect: "none" } as unknown as ViewStyle, default: {} });
const webDisabled = Platform.select<ViewStyle>({ web: { cursor: "not-allowed" } as unknown as ViewStyle, default: {} });

/**
 * Glass answers a touch with light from the point of contact (GlassLight.tsx). The point is measured against the body
 * itself, because a touch's location is reported relative to whichever child was hit. Nothing is held while at rest.
 */
function useTouchLight(enabled: boolean, body: RefObject<ViewHandle | null>) {
  const [point, setPoint] = useState<TouchPoint | null>(null);
  const down = useRef(false);
  const begin = useCallback((event: GestureResponderEvent) => {
    if (!enabled) return;
    down.current = true;
    const { pageX, pageY } = event.nativeEvent;
    body.current?.measure((_x: number, _y: number, width: number, height: number, left: number, top: number) => {
      if (!width || !height) return;
      setPoint({ x: pageX - left, y: pageY - top, width, height, key: Date.now(), released: !down.current });
    });
  }, [enabled, body]);
  const end = useCallback(() => {
    down.current = false;
    setPoint((current) => (current && !current.released ? { ...current, released: true } : current));
  }, []);
  const done = useCallback(() => setPoint(null), []);
  return { point, begin, end, done };
}

function StaticPress({ children, label, hint, role = "button", disabled, busy, selected, checked, expanded, feedback = "surface", radius, style, bodyStyle, minHit = 44, height, onHover, onFocusChange, onPress, onLongPress, onPressIn, onPressOut, onFocus, onBlur, hitSlop, ...rest }: PressProps) {
  const { motion, material, shape, color, glass } = useTheme();
  const format = useInputFormat();
  const inputMode = useInputMode();
  const [focused, setFocused] = useState(false);
  const lastHover = useRef(false);
  const inert = disabled || busy;
  const cornerRadius = radius ?? shape.radius.md;
  const body = useRef<ViewHandle>(null);
  const light = useTouchLight(!!glass && feedback !== "none", body);

  const setHover = useCallback((next: boolean) => {
    if (lastHover.current === next) return;
    lastHover.current = next;
    onHover?.(next);
  }, [onHover]);

  const slop: Insets | number | undefined = hitSlop ?? (format === "touch" && height !== undefined && height < minHit ? { top: (minHit - height) / 2, bottom: (minHit - height) / 2 } : undefined);
  const sinkDepth = feedback === "sink" ? material.pressDepth * Math.max(motion.amount, 0) : 0;
  const sinkScale = feedback === "sink" ? 1 - (1 - motion.pressScale) * motion.amount : 1;

  return (
    <Pressable
      {...rest}
      role={role as PressableProps["role"]}
      aria-label={label}
      aria-disabled={inert || undefined}
      aria-busy={busy || undefined}
      aria-selected={selected}
      aria-checked={checked}
      aria-expanded={expanded}
      accessibilityHint={hint}
      disabled={inert}
      hitSlop={slop}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={glass ? (event) => { light.begin(event); onPressIn?.(event); } : onPressIn}
      onPressOut={glass ? (event) => { light.end(); onPressOut?.(event); } : onPressOut}
      onHoverIn={onHover ? () => setHover(true) : undefined}
      onHoverOut={onHover ? () => setHover(false) : undefined}
      onFocus={(event) => { if (focusImpliesKeyboard) setInputMode("keyboard"); setFocused(true); onFocusChange?.(true); onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); onFocusChange?.(false); onBlur?.(event); }}
      style={[inert ? webDisabled : webPointer, style]}
    >
      {feedback === "none" ? (
        <>
          <View style={[height !== undefined ? { minHeight: height } : null, { borderRadius: cornerRadius }, bodyStyle, inert ? { opacity: 0.5 } : null]}>
            {children}
          </View>
          {focused && inputMode === "keyboard" ? <FocusRing radius={cornerRadius} /> : null}
        </>
      ) : (
        ({ pressed }) => (
          <>
            <View
              ref={body}
              style={[
                height !== undefined ? { minHeight: height } : null,
                { borderRadius: cornerRadius },
                bodyStyle,
                pressed && feedback === "sink" && (sinkDepth !== 0 || sinkScale !== 1)
                  ? { transform: [{ translateY: sinkDepth }, { scale: sinkScale }] }
                  : null,
                inert ? { opacity: 0.5 } : null,
              ]}
            >
              {/* Glass lights up where it is touched instead of dimming all over. */}
              {pressed && !glass ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius, backgroundColor: color.press }]} /> : null}
              {light.point ? <GlassTouch key={light.point.key} point={light.point} radius={cornerRadius} onDone={light.done} /> : null}
              {children}
            </View>
            {focused && inputMode === "keyboard" ? <FocusRing radius={cornerRadius} /> : null}
          </>
        )
      )}
    </Pressable>
  );
}

function AnimatedWebPress({ children, label, hint, role = "button", disabled, busy, selected, checked, expanded, feedback = "surface", radius, style, bodyStyle, minHit = 44, height, onHover, onFocusChange, onPress, onLongPress, onPressIn, onPressOut, onFocus, onBlur, hitSlop, ...rest }: PressProps) {
  const theme = useTheme();
  const format = useInputFormat();
  const inputMode = useInputMode();
  const { motion, material, shape, color, glass } = theme;
  const [focused, setFocused] = useState(false);
  const pressed = useSharedValue(0);
  const hovered = useSharedValue(0);
  const inert = disabled || busy;
  const cornerRadius = radius ?? shape.radius.md;
  const body = useRef<ViewHandle>(null);
  const light = useTouchLight(!!glass, body);
  // The pointer's highlight on glass: mounted on hover, kept for its fade, positioned without a render per move. The
  // position lives in a plain ref, so a Press holds no extra shared values until a pointer is over glass.
  const [pointer, setPointer] = useState<"off" | "on" | "leaving">("off");
  const track = useRef<PointerTrack>({ x: 0, y: 0, listen: null });
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const { begin: lightBegin, end: lightEnd } = light;

  const handlePressIn = useCallback((event: GestureResponderEvent) => { pressed.value = motion.amount === 0 ? fade(1, motion) : move(1, motion); lightBegin(event); onPressIn?.(event); }, [motion, onPressIn, pressed, lightBegin]);
  const handlePressOut = useCallback((event: GestureResponderEvent) => { pressed.value = motion.amount === 0 ? fade(0, motion) : move(0, motion); lightEnd(); onPressOut?.(event); }, [motion, onPressOut, pressed, lightEnd]);
  const lastHover = useRef(false);
  const setHover = useCallback((next: boolean) => {
    if (lastHover.current === next) return;
    lastHover.current = next;
    hovered.value = fade(next ? 1 : 0, motion);
    if (glass) {
      clearTimeout(leaveTimer.current);
      if (next) setPointer("on");
      else { setPointer("leaving"); leaveTimer.current = setTimeout(() => setPointer("off"), motion.fade.base + 40); }
    }
    onHover?.(next);
  }, [hovered, motion, onHover, glass]);
  const onPointerMove = useCallback((event: { clientX: number; clientY: number; currentTarget: unknown }) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect?.();
    if (!rect) return;
    const at = track.current;
    at.x = event.clientX - rect.left;
    at.y = event.clientY - rect.top;
    at.listen?.(at.x, at.y);
  }, []);

  // Glass has no uniform tint: light comes from the touch and the pointer instead.
  const overlay = useAnimatedStyle(() => ({ opacity: glass ? 0 : Math.min(1, hovered.value * 0.6 + pressed.value) }));
  const sinkDepth = feedback === "sink" ? material.pressDepth * Math.max(motion.amount, 0) : 0;
  const sinkScale = feedback === "sink" ? 1 - (1 - motion.pressScale) * motion.amount : 1;
  const sink = useAnimatedStyle(() => ({ transform: [{ translateY: pressed.value * sinkDepth }, { scale: 1 - pressed.value * (1 - sinkScale) }] }));

  const slop: Insets | number | undefined = hitSlop ?? (format === "touch" && height !== undefined && height < minHit ? { top: (minHit - height) / 2, bottom: (minHit - height) / 2 } : undefined);

  return (
    <Pressable
      {...rest}
      role={role as PressableProps["role"]}
      aria-label={label}
      aria-disabled={inert || undefined}
      aria-busy={busy || undefined}
      aria-selected={selected}
      aria-checked={checked}
      aria-expanded={expanded}
      accessibilityHint={hint}
      disabled={inert}
      hitSlop={slop}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      {...(glass ? { onPointerMove } as object : {})}
      onFocus={(event) => { if (focusImpliesKeyboard) setInputMode("keyboard"); setFocused(true); onFocusChange?.(true); onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); onFocusChange?.(false); onBlur?.(event); }}
      style={[inert ? webDisabled : webPointer, style]}
    >
      <Animated.View ref={body as never} style={[height !== undefined ? { minHeight: height } : null, { borderRadius: cornerRadius }, bodyStyle, feedback === "sink" ? sink : null, inert ? { opacity: 0.5 } : null]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: cornerRadius, backgroundColor: color.press }, overlay]} />
        {glass && pointer !== "off" && !inert ? <GlassHover track={track} leaving={pointer === "leaving"} radius={cornerRadius} /> : null}
        {light.point ? <GlassTouch key={light.point.key} point={light.point} radius={cornerRadius} onDone={light.done} /> : null}
        {children}
      </Animated.View>
      {focused && inputMode === "keyboard" ? <FocusRing radius={cornerRadius} /> : null}
    </Pressable>
  );
}

export function Press(props: PressProps) {
  // On native touch devices and for feedback="none", skip Reanimated shared values/worklets entirely.
  if (props.feedback === "none" || Platform.OS !== "web") {
    return <StaticPress {...props} />;
  }
  return <AnimatedWebPress {...props} />;
}

/** A two-layer ring: the gap keeps it visible on any fill, whatever the theme or custom colors. */
export function FocusRing({ radius, inset = -3 }: { radius: number; inset?: number }) {
  const { color } = useTheme();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: inset, left: inset, right: inset, bottom: inset, borderRadius: radius ? radius + -inset : 0, borderWidth: 2, borderColor: color.focus }} />
  );
}
