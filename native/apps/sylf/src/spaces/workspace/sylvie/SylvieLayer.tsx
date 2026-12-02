// Sylvie on the grid: her cards, the dotted lines between them, and her marker beside the card she is writing. It lives inside the
// canvas's one world layer, under the same transform as the windows, so moving the camera lays nothing out. Cards sit under windows.
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { Icon, move, useTheme } from "@sylf/design-system";
import { Connector } from "./Connector";
import { SylvieCard } from "./SylvieCard";
import { useSylvieCanvas, type PlacedCard } from "./SylvieCanvasContext";

function Marker({ card }: { card: PlacedCard }) {
  const { color, motion, shape, surface } = useTheme();
  const x = useSharedValue(card.rect.x - 18);
  const y = useSharedValue(card.rect.y - 18);
  useEffect(() => { x.value = move(card.rect.x - 18, motion, "glide"); y.value = move(card.rect.y - 18, motion, "glide"); }, [card.rect.x, card.rect.y, motion, x, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  return (
    <Animated.View testID="sylvie-canvas-marker" pointerEvents="none" aria-hidden style={[{ position: "absolute", left: 0, top: 0, zIndex: 1 }, style]}>
      <View style={[surface("float", "full"), { width: 32, height: 32, borderRadius: shape.radius.full, alignItems: "center", justifyContent: "center" }]}>
        <Icon name="sylvie" size={18} color={color.accent.ink} active />
      </View>
    </Animated.View>
  );
}

export function SylvieLayer({ overview, zoom, active = true }: { overview: boolean; zoom: SharedValue<number>; active?: boolean }) {
  const session = useSylvieCanvas();
  if (!session) return null;
  return (
    <View testID="sylvie-canvas" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {session.connections.map((line) => <Connector key={line.key} from={line.from} to={line.to} active={active && line.active} seed={line.seed} weight={line.weight} />)}
      {session.rows.flat().map((card) => <SylvieCard key={card.key} card={card} overview={overview} zoom={zoom} />)}
      {session.writing ? <Marker card={session.writing} /> : null}
    </View>
  );
}
