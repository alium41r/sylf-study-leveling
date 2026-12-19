/**
 * System Hub kit. Every hub page = HubPage frame + one hero + a small HubGrid bento. Aloft tokens only.
 *
 * ```tsx
 * import { HubPage, HubGrid, HubCard, StatTile, Ring, HubSheet, HubEmpty, HubState, HubSkeleton, HubLink, HubChip } from "./hub";
 *
 * function Page() {
 *   const [open, setOpen] = useState(false);
 *   if (loading) return <HubPage title="Stats"><HubSkeleton variant="hero" /></HubPage>;
 *   if (error) return <HubPage title="Stats"><HubState title="Couldn't load" onRetry={reload} /></HubPage>;
 *   return (
 *     <HubPage title="Stats" action={<IconButton ... />} tabs={<Segmented ... />} width="default">
 *       <HubCard span={4} label="Level">
 *         <Ring value={xp} max={next} size="min(60vw, 200px)" label={`XP ${xp} of ${next}`}>
 *           <strong>{level}</strong>
 *         </Ring>
 *       </HubCard>
 *       <HubGrid>
 *         <StatTile icon={<Flame size={18} />} value={streak} label="Streak" unit="d" />
 *         <HubCard span={2} title="Week" onClick={() => setOpen(true)}>...</HubCard>
 *       </HubGrid>
 *       <HubSheet open={open} onClose={() => setOpen(false)} title="Week">...</HubSheet>
 *     </HubPage>
 *   );
 * }
 * ```
 * Notes: HubPage already renders back, h1, gutters and max width. HubCard with onClick is a <button>:
 * do not nest buttons/links in it. HubGrid: 2 cols mobile, 4 from 640px; HubCard span clamps to 2 on mobile.
 * Sheet children mount only while open. Ring/Meter values are exposed via role="meter".
 */
export { HubPage } from "./HubPage";
export { HubGrid, HubCard } from "./HubGrid";
export { StatTile } from "./StatTile";
export { Ring } from "./Ring";
export { HubSheet } from "./HubSheet";
export { HubEmpty, HubState, HubSkeleton } from "./HubStates";
export { HubLink, HubChip } from "./HubBits";
export { HubLoading } from "./HubLoading";
