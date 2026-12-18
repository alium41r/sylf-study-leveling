// The barrel stays light: constants, the context hook and types, the pure thread reader, and lazy shells. The provider host, cards,
// connectors and the chat hook load on demand from ./lazy once Sylvie is on the canvas.
export { SylvieCanvasProvider, SylvieLayer, AskBar, StatusPill, SeeStrip } from "./lazy";
export { useSylvieCanvas, type SylvieCanvasSession, type PlacedCard, type WorkspaceShare } from "./context";
export { toThread } from "./thread";
export { ASK_BAR_HEIGHT, ASK_BESIDE_MIN_WIDTH, PILL_HEIGHT, STRIP_HEIGHT } from "./constants";
export { sylvieConsent, useSylvieConsent, type SylvieConsent } from "./consent";
