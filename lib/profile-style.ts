import {
  getContrastRatio,
  getSafeAccentText,
  isDarkColor,
  isValidHex,
  normalizeHex,
} from "./color-utils";
import { isClearOrSafeImageAddress } from "./image-address";

// ─── Option Metadata ─────────────────────────────────────────────────────────

export interface ProfileStyleOptionMeta<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly description: string;
  readonly swatch: string;
  readonly accentPreview?: string;
  /** Gallery grouping used by the Profile Studio filters. */
  readonly category?: string;
  /** Name effects only: whether the effect reads the user's name colours. */
  readonly usesColors?: boolean;
  /** Animated banners only: the banner surface reads as light (pattern ink flips dark). */
  readonly light?: boolean;
}

export interface ProfileOptionCategory {
  readonly id: string;
  readonly label: string;
}

// ─── Card Materials ──────────────────────────────────────────────────────────

export const PROFILE_CARD_STYLE_OPTIONS = [
  { id: "solid", label: "Solid", description: "Clean opaque Aloft plane", swatch: "#201b38", category: "classic" },
  { id: "gradient", label: "Gradient", description: "Two-tone vertical blend", swatch: "linear-gradient(165deg,#2c2352,#141122)", category: "classic" },
  { id: "velvet", label: "Velvet", description: "Deep plush vignette with soft crown light", swatch: "#291834", category: "classic" },
  { id: "midnight", label: "Midnight", description: "Ultra-deep obsidian falloff", swatch: "#0c0b12", category: "classic" },
  { id: "glass", label: "Glass", description: "Translucent blurred shell", swatch: "rgba(127,104,236,0.28)", category: "translucent" },
  { id: "frosted", label: "Frosted", description: "Icy mist with a bright rim", swatch: "rgba(215,226,255,0.24)", category: "translucent" },
  { id: "aurora-glass", label: "Aurora Glass", description: "Glass washed with slow drifting colour", swatch: "linear-gradient(135deg,#35e2b5,#7f68ec)", category: "translucent" },
  { id: "holographic", label: "Holographic", description: "Foil sheen that sweeps across the card", swatch: "linear-gradient(120deg,#a5f3fc,#c4b5fd,#fbcfe8,#fde68a)", category: "luxe" },
  { id: "opal", label: "Opal", description: "Milky iridescent pastel fire", swatch: "linear-gradient(135deg,#e0e7ff,#fce7f3,#ccfbf1)", category: "luxe" },
  { id: "satin", label: "Satin", description: "Diagonal fabric sheen that breathes", swatch: "linear-gradient(135deg,#3b2a5c,#6b4f9c,#3b2a5c)", category: "luxe" },
  { id: "brushed-metal", label: "Brushed Metal", description: "Fine machined grain with cool highlights", swatch: "linear-gradient(180deg,#4b5563,#9ca3af,#4b5563)", category: "luxe" },
  { id: "carbon", label: "Carbon", description: "Woven carbon-fibre twill", swatch: "repeating-linear-gradient(45deg,#18181b 0 4px,#27272a 4px 8px)", category: "texture" },
  { id: "paper", label: "Paper", description: "Warm fibrous stationery grain", swatch: "#efe6d4", category: "texture" },
  { id: "ink-wash", label: "Ink Wash", description: "Sumi-e pools of soft pigment", swatch: "radial-gradient(circle at 30% 30%,#475569,#0f172a)", category: "texture" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type ProfileCardStyle = (typeof PROFILE_CARD_STYLE_OPTIONS)[number]["id"];

export const PROFILE_CARD_STYLE_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "classic", label: "Classic" },
  { id: "translucent", label: "Translucent" },
  { id: "luxe", label: "Luxe" },
  { id: "texture", label: "Texture" },
];

// ─── Borders ─────────────────────────────────────────────────────────────────

export const PROFILE_BORDER_STYLE_OPTIONS = [
  { id: "none", label: "None", description: "Edge-to-edge, no frame", swatch: "transparent", category: "minimal" },
  { id: "subtle", label: "Subtle", description: "Quiet hairline", swatch: "#474166", category: "minimal" },
  { id: "stitched", label: "Stitched", description: "Inset dashed seam", swatch: "#6b6394", category: "minimal" },
  { id: "double", label: "Double", description: "Inlaid scholar double rule", swatch: "#eab308", accentPreview: "#eab308", category: "minimal" },
  { id: "glow", label: "Glow", description: "Soft ambient accent halo", swatch: "#7f68ec", accentPreview: "#7f68ec", category: "luminous" },
  { id: "neon", label: "Neon", description: "Crisp high-energy tube light", swatch: "#35e2b5", accentPreview: "#35e2b5", category: "luminous" },
  { id: "pulse", label: "Pulse", description: "Glow that breathes with you", swatch: "#a78bfa", accentPreview: "#a78bfa", category: "luminous" },
  { id: "gradient", label: "Gradient", description: "Two-tone edge sweep", swatch: "linear-gradient(135deg,#7f68ec,#e653ae)", category: "colour" },
  { id: "dual-tone", label: "Dual Tone", description: "Diagonal two-colour rim", swatch: "linear-gradient(135deg,#7f68ec 50%,#f472b6 50%)", category: "colour" },
  { id: "prismatic", label: "Prismatic", description: "Iridescent conic shimmer", swatch: "conic-gradient(#7f68ec,#40bafb,#4def77,#f2cc1f,#f0547b,#7f68ec)", category: "colour" },
  { id: "spectrum", label: "Spectrum", description: "Rainbow light circling the frame", swatch: "conic-gradient(#f0547b,#f2cc1f,#4def77,#40bafb,#db59f7,#f0547b)", category: "colour" },
  { id: "gilded", label: "Gilded", description: "Polished gold leaf with glints", swatch: "linear-gradient(135deg,#a16207,#fde68a,#ca8a04,#fef3c7)", category: "metal" },
  { id: "chrome", label: "Chrome", description: "Mirror-polished silver", swatch: "linear-gradient(135deg,#64748b,#f1f5f9,#94a3b8,#e2e8f0)", category: "metal" },
  { id: "ornate", label: "Ornate", description: "Filigree corner brackets", swatch: "#d4a94e", accentPreview: "#d4a94e", category: "metal" },
  { id: "ember", label: "Ember", description: "Smouldering heat that flows", swatch: "linear-gradient(135deg,#7c2d12,#f97316,#fde047)", category: "elemental" },
  { id: "frost", label: "Frost", description: "Glacial rim with inner chill", swatch: "linear-gradient(135deg,#e0f2fe,#7dd3fc,#c7d2fe)", category: "elemental" },
  { id: "pixel", label: "Pixel", description: "Stepped 8-bit outline", swatch: "#4def77", accentPreview: "#4def77", category: "elemental" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type ProfileBorderStyle = (typeof PROFILE_BORDER_STYLE_OPTIONS)[number]["id"];

export const PROFILE_BORDER_STYLE_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "minimal", label: "Minimal" },
  { id: "luminous", label: "Luminous" },
  { id: "colour", label: "Colour" },
  { id: "metal", label: "Metal" },
  { id: "elemental", label: "Elemental" },
];

// ─── Avatar Shapes ───────────────────────────────────────────────────────────

export const PROFILE_AVATAR_SHAPE_OPTIONS = [
  { id: "circle", label: "Circle", description: "Classic round portrait", swatch: "#7f68ec" },
  { id: "squircle", label: "Squircle", description: "Soft continuous corners", swatch: "#587eeb" },
  { id: "rounded", label: "Tile", description: "Gently rounded square", swatch: "#40bafb" },
  { id: "hex", label: "Hex", description: "Faceted hexagon emblem", swatch: "#35e2b5" },
  { id: "octagon", label: "Octagon", description: "Bold eight-sided crest", swatch: "#4def77" },
  { id: "pentagon", label: "Pentagon", description: "Pointed guild shield", swatch: "#f2cc1f" },
  { id: "diamond", label: "Diamond", description: "Rotated gem cut", swatch: "#f97316" },
  { id: "shield", label: "Shield", description: "Heraldic knight crest", swatch: "#f0547b" },
  { id: "flower", label: "Blossom", description: "Scalloped eight-petal bloom", swatch: "#e653ae" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type ProfileAvatarShape = (typeof PROFILE_AVATAR_SHAPE_OPTIONS)[number]["id"];

// ─── Avatar Decorations ──────────────────────────────────────────────────────

export const AVATAR_DECORATION_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "celestial", label: "Celestial" },
  { id: "nature", label: "Nature" },
  { id: "elemental", label: "Elemental" },
  { id: "arcane", label: "Arcane" },
  { id: "tech", label: "Tech" },
  { id: "cute", label: "Cute" },
  { id: "scholar", label: "Scholar" },
];

export const AVATAR_DECORATION_OPTIONS = [
  { id: "none", label: "None", description: "Just you, no frame", swatch: "#3a3650" },
  // Celestial
  { id: "aurora-ring", label: "Aurora Ring", description: "Teal-to-violet ribbons chasing each other", swatch: "#35e2b5", accentPreview: "#7f68ec", category: "celestial" },
  { id: "starlight-crown", label: "Starlight Crown", description: "Jewelled crown with twinkling points", swatch: "#facc15", accentPreview: "#fef9c3", category: "celestial" },
  { id: "orbit-spark", label: "Orbit Spark", description: "Two tilted orbits with racing starlets", swatch: "#a78bfa", accentPreview: "#f472b6", category: "celestial" },
  { id: "angel-halo", label: "Angel Halo", description: "Floating golden halo with soft rays", swatch: "#fef08a", accentPreview: "#ffffff", category: "celestial" },
  { id: "crescent-moon", label: "Crescent Moon", description: "Sleepy moon cradling drifting stars", swatch: "#c7d2fe", accentPreview: "#fde68a", category: "celestial" },
  { id: "eclipse-corona", label: "Eclipse Corona", description: "Black-sun corona with flaring streamers", swatch: "#fbbf24", accentPreview: "#1f2937", category: "celestial" },
  { id: "constellation", label: "Constellation", description: "Star chart slowly turning around you", swatch: "#93c5fd", accentPreview: "#e0e7ff", category: "celestial" },
  { id: "galaxy-spiral", label: "Galaxy Spiral", description: "Spiral arms of violet stardust", swatch: "#8b5cf6", accentPreview: "#f0abfc", category: "celestial" },
  // Nature
  { id: "sakura-petals", label: "Sakura Petals", description: "Blossom branch with drifting petals", swatch: "#f472b6", accentPreview: "#fbcfe8", category: "nature" },
  { id: "leaf-sylph", label: "Leaf Sylph", description: "Emerald leaves and spirit motes", swatch: "#4def77", accentPreview: "#a7f3d0", category: "nature" },
  { id: "autumn-maple", label: "Autumn Maple", description: "Russet maple leaves on the wind", swatch: "#ea580c", accentPreview: "#fbbf24", category: "nature" },
  { id: "lotus-bloom", label: "Lotus Bloom", description: "Layered lotus cradle that gently breathes", swatch: "#f9a8d4", accentPreview: "#fde68a", category: "nature" },
  { id: "vine-wreath", label: "Vine Wreath", description: "Hand-wound ivy wreath with buds", swatch: "#22c55e", accentPreview: "#bbf7d0", category: "nature" },
  { id: "butterfly-duet", label: "Butterfly Duet", description: "Two butterflies fluttering in orbit", swatch: "#60a5fa", accentPreview: "#f0abfc", category: "nature" },
  { id: "sunflower-halo", label: "Sunflower Halo", description: "Golden petals fanning like sun rays", swatch: "#facc15", accentPreview: "#92400e", category: "nature" },
  { id: "mushroom-friends", label: "Mushroom Friends", description: "Two little toadstools keeping watch", swatch: "#ef4444", accentPreview: "#fef3c7", category: "nature" },
  // Elemental
  { id: "solar-flare", label: "Solar Flare", description: "Rotating corona with flaring rays", swatch: "#f59e0b", accentPreview: "#fde047", category: "elemental" },
  { id: "void-flame", label: "Void Flame", description: "Violet-black flames licking upward", swatch: "#7c3aed", accentPreview: "#c084fc", category: "elemental" },
  { id: "frost-crystal", label: "Frost Crystal", description: "Six-point snowflakes on a rime halo", swatch: "#bae6fd", accentPreview: "#e0f2fe", category: "elemental" },
  { id: "lightning-arc", label: "Lightning Arc", description: "Electric arcs that strike and fade", swatch: "#38bdf8", accentPreview: "#facc15", category: "elemental" },
  { id: "inferno-ring", label: "Inferno Ring", description: "A full ring of dancing fire", swatch: "#ef4444", accentPreview: "#fdba74", category: "elemental" },
  { id: "tidal-ring", label: "Tidal Ring", description: "Rolling waves circling your frame", swatch: "#0ea5e9", accentPreview: "#a5f3fc", category: "elemental" },
  { id: "storm-cloud", label: "Storm Cloud", description: "Brooding cloud with a sudden bolt", swatch: "#64748b", accentPreview: "#fde047", category: "elemental" },
  { id: "wind-spiral", label: "Wind Spiral", description: "Swirling gusts and loose leaves", swatch: "#99f6e4", accentPreview: "#ffffff", category: "elemental" },
  // Arcane
  { id: "rune-circle", label: "Rune Circle", description: "Counter-rotating rings of glowing runes", swatch: "#a78bfa", accentPreview: "#67e8f9", category: "arcane" },
  { id: "arcane-sigil", label: "Arcane Sigil", description: "Hexagram seal that spins as it charges", swatch: "#d946ef", accentPreview: "#f5d0fe", category: "arcane" },
  { id: "crystal-prism", label: "Crystal Prism", description: "Refracting shards on a glass ring", swatch: "#60a5fa", accentPreview: "#e0f2fe", category: "arcane" },
  { id: "gilded-laurel", label: "Gilded Laurel", description: "Victor's laurel in polished gold", swatch: "#ca8a04", accentPreview: "#fef08a", category: "arcane" },
  { id: "demon-horns", label: "Demon Horns", description: "Curled horns with ember eyes", swatch: "#991b1b", accentPreview: "#f87171", category: "arcane" },
  { id: "dragon-wings", label: "Dragon Wings", description: "Membrane wings that slowly beat", swatch: "#0f766e", accentPreview: "#5eead4", category: "arcane" },
  { id: "shadow-monarch", label: "Shadow Monarch", description: "Spiked umbral aura and a crown", swatch: "#4c1d95", accentPreview: "#a78bfa", category: "arcane" },
  // Tech
  { id: "cyber-hud", label: "Cyber HUD", description: "Segmented telemetry reticle", swatch: "#40bafb", accentPreview: "#22d3ee", category: "tech" },
  { id: "glitch-frame", label: "Glitch Frame", description: "Chromatic split with scanline jitter", swatch: "#f0547b", accentPreview: "#22d3ee", category: "tech" },
  { id: "radar-pulse", label: "Radar Pulse", description: "Sweep beam with expanding pings", swatch: "#4ade80", accentPreview: "#bbf7d0", category: "tech" },
  { id: "circuit-trace", label: "Circuit Trace", description: "Signals racing along PCB traces", swatch: "#2dd4bf", accentPreview: "#fde047", category: "tech" },
  { id: "hologram", label: "Hologram", description: "Flickering projected rings", swatch: "#22d3ee", accentPreview: "#a5f3fc", category: "tech" },
  { id: "pixel-frame", label: "Pixel Frame", description: "8-bit ring with blinking hearts", swatch: "#4def77", accentPreview: "#f472b6", category: "tech" },
  { id: "data-orbit", label: "Data Orbit", description: "Binary streams in orbit", swatch: "#818cf8", accentPreview: "#22d3ee", category: "tech" },
  // Cute
  { id: "cat-ears", label: "Cat Ears", description: "Twitchy ears with pink insides", swatch: "#e653ae", accentPreview: "#f9a8d4", category: "cute" },
  { id: "bunny-ears", label: "Bunny Ears", description: "Floppy ears that bob along", swatch: "#f5f5f4", accentPreview: "#fbcfe8", category: "cute" },
  { id: "fox-ears", label: "Fox Ears", description: "Russet ears with snowy tips", swatch: "#ea580c", accentPreview: "#fff7ed", category: "cute" },
  { id: "bubble-pearl", label: "Bubble Pearl", description: "Iridescent soap bubbles floating up", swatch: "#93c5fd", accentPreview: "#f5d0fe", category: "cute" },
  { id: "heart-orbit", label: "Heart Orbit", description: "Little hearts circling and beating", swatch: "#fb7185", accentPreview: "#fecdd3", category: "cute" },
  { id: "candy-stars", label: "Candy Stars", description: "Sugary pastel stars that pop", swatch: "#f0abfc", accentPreview: "#fde68a", category: "cute" },
  { id: "cloud-puff", label: "Cloud Puff", description: "A soft cloud cushion with sparkles", swatch: "#e0e7ff", accentPreview: "#ffffff", category: "cute" },
  { id: "ribbon-bow", label: "Ribbon Bow", description: "Satin bow tied on top", swatch: "#f43f5e", accentPreview: "#fda4af", category: "cute" },
  // Scholar
  { id: "graduation-cap", label: "Graduation Cap", description: "Mortarboard with a swinging tassel", swatch: "#1e293b", accentPreview: "#facc15", category: "scholar" },
  { id: "lofi-headphones", label: "Lo-fi Headphones", description: "Cosy headphones with floating notes", swatch: "#8b5cf6", accentPreview: "#f9a8d4", category: "scholar" },
  { id: "coffee-steam", label: "Coffee Break", description: "Warm mug with curling steam", swatch: "#92400e", accentPreview: "#fde68a", category: "scholar" },
  { id: "focus-ring", label: "Focus Ring", description: "A study timer sweeping round", swatch: "#7f68ec", accentPreview: "#35e2b5", category: "scholar" },
  { id: "doodle-margin", label: "Notebook Doodles", description: "Hand-drawn stars and squiggles", swatch: "#60a5fa", accentPreview: "#facc15", category: "scholar" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type AvatarDecorationId = (typeof AVATAR_DECORATION_OPTIONS)[number]["id"];

// ─── Profile Effects ─────────────────────────────────────────────────────────

export const PROFILE_EFFECT_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "nature", label: "Nature" },
  { id: "cosmic", label: "Cosmic" },
  { id: "magic", label: "Magic" },
  { id: "fire", label: "Fire" },
  { id: "tech", label: "Tech" },
  { id: "party", label: "Party" },
  { id: "calm", label: "Calm" },
];

export const PROFILE_EFFECT_OPTIONS = [
  { id: "none", label: "None", description: "Calm, static card", swatch: "#2c2840" },
  // Nature
  { id: "falling-petals", label: "Falling Petals", description: "Sakura petals tumbling down", swatch: "#f472b6", category: "nature" },
  { id: "autumn-leaves", label: "Autumn Leaves", description: "Maple leaves spinning on the breeze", swatch: "#ea580c", category: "nature" },
  { id: "snowfall", label: "Snowfall", description: "Quiet flakes drifting down", swatch: "#e2e8f0", category: "nature" },
  { id: "blizzard", label: "Blizzard", description: "Wind-driven snow through cold fog", swatch: "#cbd5e1", category: "nature" },
  { id: "dandelion-seeds", label: "Dandelion Seeds", description: "Wishes floating up and away", swatch: "#fef9c3", category: "nature" },
  { id: "fireflies", label: "Fireflies", description: "Warm woodland motes blinking", swatch: "#facc15", category: "nature" },
  { id: "butterflies", label: "Butterflies", description: "Wings fluttering across the card", swatch: "#60a5fa", category: "nature" },
  { id: "rain-glass", label: "Rain Glass", description: "Beads of rain on a window", swatch: "#60a5fa", category: "nature" },
  { id: "thunderstorm", label: "Thunderstorm", description: "Slanted rain with lightning flashes", swatch: "#818cf8", category: "nature" },
  { id: "petal-wind", label: "Petal Wind", description: "A gust carrying blossoms sideways", swatch: "#fda4af", category: "nature" },
  { id: "feather-fall", label: "Feather Fall", description: "Soft white feathers rocking down", swatch: "#f8fafc", category: "nature" },
  { id: "sky-lanterns", label: "Sky Lanterns", description: "Paper lanterns rising into the night", swatch: "#fb923c", category: "nature" },
  // Cosmic
  { id: "shooting-stars", label: "Shooting Stars", description: "Bright streaks across the sky", swatch: "#818cf8", category: "cosmic" },
  { id: "meteor-shower", label: "Meteor Shower", description: "A dense volley of meteors", swatch: "#a5b4fc", category: "cosmic" },
  { id: "comet-trail", label: "Comet Trail", description: "One grand comet with a glowing tail", swatch: "#67e8f9", category: "cosmic" },
  { id: "star-twinkle", label: "Star Twinkle", description: "A field of blinking stars", swatch: "#e0e7ff", category: "cosmic" },
  { id: "sparkle-dust", label: "Sparkle Dust", description: "Glinting four-point sparkles", swatch: "#fde047", category: "cosmic" },
  { id: "galaxy-dust", label: "Galaxy Dust", description: "Violet stardust drifting sideways", swatch: "#a78bfa", category: "cosmic" },
  { id: "nebula-drift", label: "Nebula Drift", description: "Coloured gas clouds and pinprick stars", swatch: "#c026d3", category: "cosmic" },
  { id: "aurora-curtain", label: "Aurora Curtain", description: "Northern-light ribbons swaying", swatch: "#35e2b5", category: "cosmic" },
  { id: "moonbeams", label: "Moonbeams", description: "Silver light shafts and floating dust", swatch: "#c7d2fe", category: "cosmic" },
  // Magic
  { id: "arcane-runes", label: "Arcane Runes", description: "Glowing glyphs ascending", swatch: "#a78bfa", category: "magic" },
  { id: "fairy-dust", label: "Fairy Dust", description: "Golden glitter swirling upward", swatch: "#fcd34d", category: "magic" },
  { id: "spirit-wisps", label: "Spirit Wisps", description: "Blue will-o'-wisps wandering", swatch: "#67e8f9", category: "magic" },
  { id: "floating-hearts", label: "Floating Hearts", description: "Hearts bobbing up gently", swatch: "#fb7185", category: "magic" },
  { id: "rising-bubbles", label: "Rising Bubbles", description: "Iridescent bubbles wobbling up", swatch: "#93c5fd", category: "magic" },
  { id: "crystal-shards", label: "Crystal Shards", description: "Glinting shards tumbling slowly", swatch: "#bae6fd", category: "magic" },
  { id: "prism-shimmer", label: "Prism Shimmer", description: "Iridescent light sweeping across", swatch: "#db59f7", category: "magic" },
  { id: "holo-foil", label: "Holo Foil", description: "Trading-card rainbow foil", swatch: "#a5f3fc", category: "magic" },
  // Fire
  { id: "floating-embers", label: "Floating Embers", description: "Hearth sparks rising", swatch: "#f97316", category: "fire" },
  { id: "phoenix-ash", label: "Phoenix Ash", description: "Embers and ash on a heat haze", swatch: "#dc2626", category: "fire" },
  { id: "solar-rays", label: "Solar Rays", description: "Warm god rays and hot motes", swatch: "#fbbf24", category: "fire" },
  // Tech
  { id: "cyber-rain", label: "Cyber Rain", description: "Vertical neon data streaks", swatch: "#22d3ee", category: "tech" },
  { id: "matrix-code", label: "Matrix Code", description: "Cascading glyph columns", swatch: "#4ade80", category: "tech" },
  { id: "binary-stream", label: "Binary Stream", description: "Ones and zeros sliding past", swatch: "#818cf8", category: "tech" },
  { id: "glitch-scan", label: "Glitch Scan", description: "CRT scanlines and glitch bars", swatch: "#f0547b", category: "tech" },
  { id: "data-motes", label: "Data Motes", description: "Square pixels flickering up", swatch: "#2dd4bf", category: "tech" },
  // Party
  { id: "confetti-celebration", label: "Confetti", description: "Festive confetti fluttering down", swatch: "#f0547b", category: "party" },
  { id: "streamers", label: "Streamers", description: "Curly ribbons twirling", swatch: "#facc15", category: "party" },
  { id: "music-notes", label: "Music Notes", description: "Notes floating off the page", swatch: "#c084fc", category: "party" },
  { id: "balloon-rise", label: "Balloons", description: "Balloons bobbing skyward", swatch: "#f472b6", category: "party" },
  // Calm
  { id: "lofi-rain", label: "Lo-fi Rain", description: "Soft rain and warm window bokeh", swatch: "#64748b", category: "calm" },
  { id: "dust-motes", label: "Dust Motes", description: "Sunbeam with tiny floating dust", swatch: "#fde68a", category: "calm" },
  { id: "zen-ripples", label: "Zen Ripples", description: "Slow rings spreading on still water", swatch: "#5eead4", category: "calm" },
  { id: "ink-bloom", label: "Ink Bloom", description: "Pigment clouds unfurling", swatch: "#475569", category: "calm" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type ProfileEffectId = (typeof PROFILE_EFFECT_OPTIONS)[number]["id"];

export const EFFECT_DENSITY_OPTIONS = [
  { id: "subtle", label: "Subtle", description: "A few quiet particles", swatch: "#475569" },
  { id: "balanced", label: "Balanced", description: "The intended amount", swatch: "#7f68ec" },
  { id: "lush", label: "Lush", description: "Full, abundant motion", swatch: "#e653ae" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type EffectDensity = (typeof EFFECT_DENSITY_OPTIONS)[number]["id"];

export const MOTION_SPEED_OPTIONS = [
  { id: "calm", label: "Calm", description: "Slow, meditative motion", swatch: "#475569" },
  { id: "normal", label: "Normal", description: "Natural pacing", swatch: "#7f68ec" },
  { id: "lively", label: "Lively", description: "Energetic, quicker loops", swatch: "#e653ae" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type MotionSpeed = (typeof MOTION_SPEED_OPTIONS)[number]["id"];

// ─── Banners ─────────────────────────────────────────────────────────────────

export const BANNER_MODE_OPTIONS = [
  { id: "gradient", label: "Gradient", description: "Custom angled colour sweep", swatch: "linear-gradient(135deg,#5a51e8,#e653ae)" },
  { id: "animated", label: "Animated", description: "Living illustrated scene", swatch: "linear-gradient(135deg,#15655a,#49269c)" },
  { id: "image", label: "Image", description: "Your uploaded or linked banner", swatch: "#312b4d" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type BannerMode = (typeof BANNER_MODE_OPTIONS)[number]["id"];

export const BANNER_ANIMATED_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "skies", label: "Skies" },
  { id: "landscapes", label: "Landscapes" },
  { id: "cosmic", label: "Cosmic" },
  { id: "neon", label: "Neon" },
  { id: "dreamy", label: "Dreamy" },
  { id: "elemental", label: "Elemental" },
];

export const BANNER_ANIMATED_OPTIONS = [
  // Skies
  { id: "aurora-waves", label: "Aurora Waves", description: "Polar ribbons over a teal night", swatch: "linear-gradient(135deg,#15655A,#49269C)", category: "skies" },
  { id: "northern-lights", label: "Northern Lights", description: "Aurora above snowy peaks", swatch: "linear-gradient(180deg,#052e2b,#0f766e,#1e1b4b)", category: "skies" },
  { id: "sunset-shimmer", label: "Sunset Shimmer", description: "Rose-to-amber dusk with a low sun", swatch: "linear-gradient(135deg,#9f1239,#ea580c)", category: "skies" },
  { id: "golden-hour", label: "Golden Hour", description: "Honeyed light over rolling hills", swatch: "linear-gradient(180deg,#f59e0b,#fb7185)", category: "skies" },
  { id: "cloud-kingdom", label: "Cloud Kingdom", description: "Pastel day sky with drifting clouds", swatch: "linear-gradient(180deg,#bfdbfe,#fbcfe8)", category: "skies", light: true },
  { id: "rainy-window", label: "Rainy Window", description: "City bokeh behind streaking rain", swatch: "linear-gradient(180deg,#1e293b,#334155)", category: "skies" },
  // Landscapes
  { id: "mountain-dawn", label: "Mountain Dawn", description: "Layered ridges at first light", swatch: "linear-gradient(180deg,#fda4af,#c4b5fd,#312e81)", category: "landscapes" },
  { id: "alpine-night", label: "Alpine Night", description: "Moonlit peaks under a star field", swatch: "linear-gradient(180deg,#0f172a,#1e3a8a)", category: "landscapes" },
  { id: "pine-mist", label: "Pine Mist", description: "Evergreen forest wrapped in fog", swatch: "linear-gradient(180deg,#134e4a,#0f172a)", category: "landscapes" },
  { id: "desert-dunes", label: "Desert Dunes", description: "Sand ridges under a white sun", swatch: "linear-gradient(180deg,#fdba74,#c2410c)", category: "landscapes" },
  { id: "ocean-horizon", label: "Ocean Horizon", description: "Moon path over rolling waves", swatch: "linear-gradient(180deg,#1e3a8a,#0c4a6e)", category: "landscapes" },
  { id: "lavender-hills", label: "Lavender Hills", description: "Purple fields under a soft sky", swatch: "linear-gradient(180deg,#ddd6fe,#7c3aed)", category: "landscapes", light: true },
  { id: "cherry-dusk", label: "Cherry Dusk", description: "Blossom hills with falling petals", swatch: "linear-gradient(180deg,#831843,#f472b6)", category: "landscapes" },
  { id: "ink-wash", label: "Ink Wash", description: "Sumi-e mountains in mist", swatch: "linear-gradient(180deg,#e7e5e4,#78716c)", category: "landscapes", light: true },
  { id: "tropical-lagoon", label: "Tropical Lagoon", description: "Turquoise water and a warm sun", swatch: "linear-gradient(180deg,#22d3ee,#0d9488)", category: "landscapes" },
  { id: "lofi-rooftop", label: "Lo-fi Rooftop", description: "Dusk skyline with warm windows", swatch: "linear-gradient(180deg,#4c1d95,#be185d)", category: "landscapes" },
  // Cosmic
  { id: "starfield-drift", label: "Starfield Drift", description: "Parallax stars in deep blue", swatch: "linear-gradient(135deg,#0f172a,#312e81)", category: "cosmic" },
  { id: "void-nebula", label: "Void Nebula", description: "Monarch violet gas clouds", swatch: "linear-gradient(135deg,#1e1b4b,#581c87)", category: "cosmic" },
  { id: "deep-space", label: "Deep Space", description: "A ringed planet over the void", swatch: "linear-gradient(135deg,#020617,#1e1b4b)", category: "cosmic" },
  { id: "cosmic-rose", label: "Cosmic Rose", description: "Pink nebula blooming", swatch: "linear-gradient(135deg,#4a044e,#be185d)", category: "cosmic" },
  { id: "eclipse", label: "Eclipse", description: "A black sun and burning corona", swatch: "radial-gradient(circle,#000 30%,#f59e0b 34%,#1c1917 60%)", category: "cosmic" },
  { id: "galaxy-swirl", label: "Galaxy Swirl", description: "A spiral galaxy slowly turning", swatch: "radial-gradient(circle,#f0abfc,#6d28d9 40%,#0f0a1e 75%)", category: "cosmic" },
  // Neon
  { id: "cyber-grid", label: "Cyber Grid", description: "Neon horizon grid in motion", swatch: "linear-gradient(135deg,#083344,#701a75)", category: "neon" },
  { id: "synthwave-sunset", label: "Synthwave Sunset", description: "Striped sun over a scrolling grid", swatch: "linear-gradient(180deg,#f472b6,#7e22ce,#1e1b4b)", category: "neon" },
  { id: "neon-city", label: "Neon City", description: "Skyline with flickering signs", swatch: "linear-gradient(180deg,#1e1b4b,#be185d)", category: "neon" },
  { id: "arcade-pulse", label: "Arcade Pulse", description: "Scanlined glow and pixel stars", swatch: "linear-gradient(135deg,#312e81,#db2777)", category: "neon" },
  { id: "matrix-rain", label: "Matrix Rain", description: "Green glyph cascades", swatch: "linear-gradient(180deg,#022c22,#052e16)", category: "neon" },
  // Dreamy
  { id: "liquid-silk", label: "Liquid Silk", description: "Indigo satin folds rippling", swatch: "linear-gradient(135deg,#3b0764,#6d28d9)", category: "dreamy" },
  { id: "prism-mesh", label: "Prism Mesh", description: "Soft multi-hue light mesh", swatch: "linear-gradient(135deg,#2563eb,#db2777)", category: "dreamy" },
  { id: "sakura-breeze", label: "Sakura Breeze", description: "Blossom dusk with drifting petals", swatch: "linear-gradient(135deg,#500724,#be185d)", category: "dreamy" },
  { id: "candy-cloud", label: "Candy Cloud", description: "Cotton-candy pastel swirl", swatch: "linear-gradient(135deg,#fbcfe8,#c7d2fe,#bae6fd)", category: "dreamy", light: true },
  { id: "holographic", label: "Holographic", description: "Shifting iridescent foil", swatch: "linear-gradient(120deg,#a5f3fc,#c4b5fd,#fbcfe8,#fde68a)", category: "dreamy", light: true },
  { id: "mint-breeze", label: "Mint Breeze", description: "Fresh mint and seafoam drift", swatch: "linear-gradient(135deg,#a7f3d0,#5eead4,#93c5fd)", category: "dreamy", light: true },
  // Elemental
  { id: "ember-flow", label: "Ember Flow", description: "Molten charcoal with rising sparks", swatch: "linear-gradient(135deg,#451a03,#c2410c)", category: "elemental" },
  { id: "molten-core", label: "Molten Core", description: "Lava blobs churning", swatch: "linear-gradient(135deg,#450a0a,#dc2626,#f59e0b)", category: "elemental" },
  { id: "ocean-caustics", label: "Ocean Caustics", description: "Sunlit underwater ripples", swatch: "linear-gradient(135deg,#0c4a6e,#0d9488)", category: "elemental" },
  { id: "glacier", label: "Glacier", description: "Blue ice and drifting snow", swatch: "linear-gradient(180deg,#e0f2fe,#38bdf8,#1e3a8a)", category: "elemental" },
  { id: "storm-front", label: "Storm Front", description: "Heavy clouds and lightning", swatch: "linear-gradient(180deg,#1e293b,#475569)", category: "elemental" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type BannerAnimatedId = (typeof BANNER_ANIMATED_OPTIONS)[number]["id"];

export interface BannerGradientConfig {
  from: string;
  via?: string;
  to: string;
  angle: number;
}

export interface BannerGradientPreset {
  readonly id: string;
  readonly label: string;
  readonly gradient: BannerGradientConfig;
}

export const BANNER_GRADIENT_PRESETS: readonly BannerGradientPreset[] = [
  { id: "aloft-iris", label: "Aloft Iris", gradient: { from: "#31245c", via: "#251c48", to: "#18132d", angle: 135 } },
  { id: "twilight", label: "Twilight", gradient: { from: "#1e1b4b", via: "#6d28d9", to: "#db2777", angle: 120 } },
  { id: "afterglow", label: "Afterglow", gradient: { from: "#7c2d12", via: "#ea580c", to: "#fbbf24", angle: 160 } },
  { id: "lagoon", label: "Lagoon", gradient: { from: "#064e3b", via: "#0d9488", to: "#22d3ee", angle: 135 } },
  { id: "rosewater", label: "Rosewater", gradient: { from: "#881337", via: "#e11d48", to: "#fda4af", angle: 145 } },
  { id: "deep-sea", label: "Deep Sea", gradient: { from: "#020617", via: "#1e3a8a", to: "#0ea5e9", angle: 180 } },
  { id: "matcha", label: "Matcha", gradient: { from: "#14532d", via: "#4d7c0f", to: "#bef264", angle: 135 } },
  { id: "peach-fizz", label: "Peach Fizz", gradient: { from: "#fda4af", via: "#fdba74", to: "#fde68a", angle: 120 } },
  { id: "lilac-haze", label: "Lilac Haze", gradient: { from: "#c4b5fd", via: "#f0abfc", to: "#fbcfe8", angle: 135 } },
  { id: "glacier-mint", label: "Glacier Mint", gradient: { from: "#a5f3fc", via: "#99f6e4", to: "#d9f99d", angle: 150 } },
  { id: "obsidian", label: "Obsidian", gradient: { from: "#09090b", via: "#27272a", to: "#52525b", angle: 160 } },
  { id: "royal", label: "Royal", gradient: { from: "#1e3a8a", via: "#4338ca", to: "#a16207", angle: 135 } },
  { id: "vapor", label: "Vapor", gradient: { from: "#22d3ee", via: "#a855f7", to: "#f472b6", angle: 100 } },
  { id: "inferno", label: "Inferno", gradient: { from: "#1c1917", via: "#b91c1c", to: "#f97316", angle: 200 } },
  { id: "evergreen", label: "Evergreen", gradient: { from: "#022c22", via: "#065f46", to: "#134e4a", angle: 135 } },
  { id: "plum-wine", label: "Plum Wine", gradient: { from: "#2e1065", via: "#701a75", to: "#4a044e", angle: 145 } },
  { id: "sandstone", label: "Sandstone", gradient: { from: "#fef3c7", via: "#fcd34d", to: "#d97706", angle: 135 } },
  { id: "storm", label: "Storm", gradient: { from: "#0f172a", via: "#334155", to: "#64748b", angle: 170 } },
  { id: "bubblegum", label: "Bubblegum", gradient: { from: "#f9a8d4", via: "#f472b6", to: "#c084fc", angle: 125 } },
  { id: "sunrise", label: "Sunrise", gradient: { from: "#312e81", via: "#db2777", to: "#fbbf24", angle: 180 } },
  { id: "arctic", label: "Arctic", gradient: { from: "#e0f2fe", via: "#bae6fd", to: "#818cf8", angle: 135 } },
  { id: "cyberpunk", label: "Cyberpunk", gradient: { from: "#facc15", via: "#ec4899", to: "#06b6d4", angle: 120 } },
  { id: "moss", label: "Moss", gradient: { from: "#1a2e05", via: "#3f6212", to: "#a3e635", angle: 160 } },
  { id: "cocoa", label: "Cocoa", gradient: { from: "#1c0f08", via: "#78350f", to: "#d6a16a", angle: 145 } },
];

export const BANNER_PATTERN_OPTIONS = [
  { id: "none", label: "None", description: "Clean, unpatterned", swatch: "#26213d" },
  { id: "dots", label: "Dots", description: "Fine dot matrix", swatch: "#473f6e", category: "geometric" },
  { id: "grid", label: "Grid", description: "Architectural grid", swatch: "#473f6e", category: "geometric" },
  { id: "hex", label: "Hex", description: "Honeycomb weave", swatch: "#473f6e", category: "geometric" },
  { id: "diagonal", label: "Diagonal", description: "45° hatching", swatch: "#473f6e", category: "geometric" },
  { id: "crosshatch", label: "Crosshatch", description: "Engraved cross lines", swatch: "#473f6e", category: "geometric" },
  { id: "checker", label: "Checker", description: "Soft checkerboard", swatch: "#473f6e", category: "geometric" },
  { id: "triangles", label: "Triangles", description: "Tessellated triangles", swatch: "#473f6e", category: "geometric" },
  { id: "diamonds", label: "Diamonds", description: "Argyle lattice", swatch: "#473f6e", category: "geometric" },
  { id: "isometric", label: "Isometric", description: "Stacked 3D cubes", swatch: "#473f6e", category: "geometric" },
  { id: "plus", label: "Plus", description: "Swiss cross grid", swatch: "#473f6e", category: "geometric" },
  { id: "chevron", label: "Chevron", description: "Bold arrow bands", swatch: "#473f6e", category: "geometric" },
  { id: "zigzag", label: "Zigzag", description: "Lightning zigzags", swatch: "#473f6e", category: "geometric" },
  { id: "waves", label: "Waves", description: "Layered sine ripples", swatch: "#473f6e", category: "organic" },
  { id: "topo", label: "Topo", description: "Contour map rings", swatch: "#473f6e", category: "organic" },
  { id: "scales", label: "Scales", description: "Seigaiha fish scales", swatch: "#473f6e", category: "organic" },
  { id: "rings", label: "Rings", description: "Overlapping circles", swatch: "#473f6e", category: "organic" },
  { id: "bricks", label: "Bricks", description: "Running-bond masonry", swatch: "#473f6e", category: "organic" },
  { id: "blossoms", label: "Blossoms", description: "Tiny scattered flowers", swatch: "#473f6e", category: "organic" },
  { id: "grain", label: "Film Grain", description: "Analogue noise texture", swatch: "#473f6e", category: "organic" },
  { id: "stars", label: "Stars", description: "Scattered pinpricks", swatch: "#473f6e", category: "playful" },
  { id: "constellation", label: "Constellation", description: "Joined star chart", swatch: "#473f6e", category: "playful" },
  { id: "confetti", label: "Confetti", description: "Scattered party bits", swatch: "#473f6e", category: "playful" },
  { id: "polka", label: "Polka", description: "Big retro dots", swatch: "#473f6e", category: "playful" },
  { id: "circuit", label: "Circuit", description: "Printed circuit traces", swatch: "#473f6e", category: "playful" },
  { id: "scanlines", label: "Scanlines", description: "CRT horizontal lines", swatch: "#473f6e", category: "playful" },
  { id: "halftone", label: "Halftone", description: "Comic-print dot fade", swatch: "#473f6e", category: "playful" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type BannerPatternId = (typeof BANNER_PATTERN_OPTIONS)[number]["id"];

export const BANNER_PATTERN_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "geometric", label: "Geometric" },
  { id: "organic", label: "Organic" },
  { id: "playful", label: "Playful" },
];

export const BANNER_POSITION_OPTIONS = [
  { id: "top", label: "Top", description: "Align focal point to top", swatch: "#4c4669" },
  { id: "center", label: "Center", description: "Center focal point", swatch: "#4c4669" },
  { id: "bottom", label: "Bottom", description: "Align focal point to bottom", swatch: "#4c4669" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type BannerPosition = (typeof BANNER_POSITION_OPTIONS)[number]["id"];

// ─── Card Backgrounds ────────────────────────────────────────────────────────

export const BACKGROUND_EFFECT_OPTIONS = [
  { id: "none", label: "None", description: "Pure card surface", swatch: "#1f1b33" },
  { id: "mesh-glow", label: "Mesh Glow", description: "Corner blooms in your colours", swatch: "#6d28d9", category: "glow" },
  { id: "radial-spotlight", label: "Spotlight", description: "Warm light behind your avatar", swatch: "#d97706", category: "glow" },
  { id: "edge-glow", label: "Edge Glow", description: "Accent light pooling at the edges", swatch: "#7c3aed", category: "glow" },
  { id: "light-leak", label: "Light Leak", description: "Film-camera warm leak, drifting", swatch: "#f97316", category: "glow" },
  { id: "aurora-veil", label: "Aurora Veil", description: "Teal-violet wash from above", swatch: "#0d9488", category: "glow" },
  { id: "nebula-cloud", label: "Nebula Cloud", description: "Slowly churning gas clouds", swatch: "#a21caf", category: "glow" },
  { id: "prism-veil", label: "Prism Veil", description: "Faint rainbow refraction", swatch: "#38bdf8", category: "glow" },
  { id: "bokeh", label: "Bokeh", description: "Out-of-focus luminous orbs", swatch: "#db2777", category: "glow" },
  { id: "vignette", label: "Vignette", description: "Cinematic darkened corners", swatch: "#0f0d17", category: "texture" },
  { id: "grain-silk", label: "Grain Silk", description: "Tactile silk threads", swatch: "#52525b", category: "texture" },
  { id: "paper-fibre", label: "Paper Fibre", description: "Analogue speckled grain", swatch: "#78716c", category: "texture" },
  { id: "holo-sheen", label: "Holo Sheen", description: "Diagonal foil sheen", swatch: "#a5f3fc", category: "texture" },
  { id: "crosshatch-fade", label: "Crosshatch", description: "Engraved lines fading down", swatch: "#475569", category: "texture" },
  { id: "starlight", label: "Starlight", description: "Constellations behind content", swatch: "#4f46e5", category: "pattern" },
  { id: "constellation-map", label: "Star Chart", description: "Linked stars and orbits", swatch: "#6366f1", category: "pattern" },
  { id: "grid-fade", label: "Grid Fade", description: "Technical grid fading to ground", swatch: "#0284c7", category: "pattern" },
  { id: "dot-fade", label: "Dot Fade", description: "Halftone dots dissolving", swatch: "#0891b2", category: "pattern" },
  { id: "wave-lines", label: "Wave Lines", description: "Flowing contour lines", swatch: "#0ea5e9", category: "pattern" },
  { id: "ripple-rings", label: "Ripple Rings", description: "Concentric rings from the avatar", swatch: "#14b8a6", category: "pattern" },
  { id: "orbit-rings", label: "Orbit Rings", description: "Tilted orbital ellipses", swatch: "#8b5cf6", category: "pattern" },
  { id: "sunburst", label: "Sunburst", description: "Rays fanning from the top", swatch: "#eab308", category: "pattern" },
  { id: "twilight", label: "Twilight", description: "Your accent fading down like dusk", swatch: "#7c3aed", category: "glow" },
  { id: "halo", label: "Halo", description: "A breathing ring of light behind your avatar", swatch: "#a78bfa", category: "glow" },
  { id: "candlelight", label: "Candlelight", description: "Warm flickering glow from below", swatch: "#f59e0b", category: "glow" },
  { id: "lava-lamp", label: "Lava Lamp", description: "Soft blobs rising and merging", swatch: "#ec4899", category: "glow" },
  { id: "god-rays", label: "God Rays", description: "Beams of light swaying from above", swatch: "#fde68a", category: "glow" },
  { id: "watercolour", label: "Watercolour", description: "Pigment blooms soaked into paper", swatch: "#f472b6", category: "texture" },
  { id: "linen", label: "Linen", description: "Fine woven threads", swatch: "#a8a29e", category: "texture" },
  { id: "brushed-metal", label: "Brushed Metal", description: "Hairline grain with a sheen", swatch: "#94a3b8", category: "texture" },
  { id: "topographic", label: "Topography", description: "Contour lines of a quiet hill", swatch: "#14b8a6", category: "pattern" },
  { id: "pinstripe", label: "Pinstripe", description: "Tailored diagonal stripes", swatch: "#64748b", category: "pattern" },
  { id: "honeycomb", label: "Honeycomb", description: "Hex cells fading from the corner", swatch: "#f59e0b", category: "pattern" },
  { id: "rainfall", label: "Rainfall", description: "Thin streaks falling past", swatch: "#38bdf8", category: "pattern" },
  { id: "scanlines", label: "Scanlines", description: "Slow-rolling CRT lines", swatch: "#22d3ee", category: "pattern" },
  { id: "confetti", label: "Confetti", description: "Scattered celebratory dots", swatch: "#f472b6", category: "pattern" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type BackgroundEffectId = (typeof BACKGROUND_EFFECT_OPTIONS)[number]["id"];

export const BACKGROUND_EFFECT_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "glow", label: "Glow" },
  { id: "texture", label: "Texture" },
  { id: "pattern", label: "Pattern" },
];

// ─── Display Name ────────────────────────────────────────────────────────────

export const NAME_EFFECT_CATEGORIES: readonly ProfileOptionCategory[] = [
  { id: "custom", label: "Your colours" },
  { id: "spectrum", label: "Spectrum" },
  { id: "metal", label: "Metal" },
  { id: "elemental", label: "Elemental" },
  { id: "retro", label: "Retro" },
];

export const NAME_EFFECT_OPTIONS = [
  { id: "solid", label: "Solid", description: "Crisp single ink", swatch: "#f8fafc", category: "custom", usesColors: true },
  { id: "gradient", label: "Gradient", description: "Smooth two-colour blend", swatch: "linear-gradient(90deg,#a78bfa,#f472b6)", category: "custom", usesColors: true },
  { id: "shimmer", label: "Shimmer", description: "A glint sweeping across", swatch: "linear-gradient(90deg,#cbd5e1,#ffffff,#cbd5e1)", category: "custom", usesColors: true },
  { id: "neon-glow", label: "Neon Glow", description: "Backlit tube halo", swatch: "#35e2b5", category: "custom", usesColors: true },
  { id: "pulse-glow", label: "Pulse Glow", description: "A halo that breathes", swatch: "#a78bfa", category: "custom", usesColors: true },
  { id: "outline", label: "Outline", description: "Hollow stroked letters", swatch: "transparent", category: "custom", usesColors: true },
  { id: "rainbow", label: "Rainbow", description: "Flowing full spectrum", swatch: "linear-gradient(90deg,#f0547b,#f2cc1f,#4def77,#40bafb,#db59f7)", category: "spectrum" },
  { id: "holographic", label: "Holographic", description: "Pastel foil shifting hue", swatch: "linear-gradient(90deg,#a5f3fc,#c4b5fd,#fbcfe8,#fde68a)", category: "spectrum" },
  { id: "aurora", label: "Aurora", description: "Teal-violet flowing light", swatch: "linear-gradient(90deg,#5eead4,#818cf8,#c084fc)", category: "spectrum" },
  { id: "galaxy", label: "Galaxy", description: "Deep space with starlight", swatch: "linear-gradient(90deg,#6366f1,#c026d3,#f0abfc)", category: "spectrum" },
  { id: "candy", label: "Candy", description: "Sugary pastel stripes", swatch: "linear-gradient(90deg,#f9a8d4,#fde68a,#a5f3fc)", category: "spectrum" },
  { id: "chrome", label: "Chrome", description: "Mirror-polished metal", swatch: "linear-gradient(180deg,#f8fafc,#64748b,#e2e8f0)", category: "metal" },
  { id: "gold-foil", label: "Gold Foil", description: "Stamped gold with a glint", swatch: "linear-gradient(180deg,#fef3c7,#ca8a04,#fde68a)", category: "metal" },
  { id: "ember", label: "Ember", description: "Molten amber to crimson", swatch: "linear-gradient(90deg,#fde047,#f97316,#ef4444)", category: "elemental" },
  { id: "inferno", label: "Inferno", description: "Animated rising flame", swatch: "linear-gradient(0deg,#dc2626,#f97316,#fde047)", category: "elemental" },
  { id: "frost", label: "Frost", description: "Glacial ice-blue", swatch: "linear-gradient(90deg,#e0f2fe,#38bdf8)", category: "elemental" },
  { id: "ocean-flow", label: "Ocean Flow", description: "Rolling teal current", swatch: "linear-gradient(90deg,#0ea5e9,#2dd4bf,#0ea5e9)", category: "elemental" },
  { id: "toxic", label: "Toxic", description: "Radioactive green glow", swatch: "#a3e635", category: "elemental" },
  { id: "sakura", label: "Sakura", description: "Blossom pink blend", swatch: "linear-gradient(90deg,#fbcfe8,#f472b6,#fda4af)", category: "elemental" },
  { id: "sunset", label: "Sunset", description: "Rose-to-gold evening", swatch: "linear-gradient(90deg,#fb7185,#fbbf24)", category: "retro" },
  { id: "vaporwave", label: "Vaporwave", description: "Pink-cyan aesthetic", swatch: "linear-gradient(90deg,#f472b6,#22d3ee)", category: "retro" },
  { id: "glitch", label: "Glitch", description: "Chromatic split jitter", swatch: "linear-gradient(90deg,#22d3ee,#f0547b)", category: "retro", usesColors: true },
  { id: "retro-3d", label: "Retro 3D", description: "Stacked arcade shadow", swatch: "#f472b6", category: "retro", usesColors: true },
  { id: "split-ink", label: "Split Ink", description: "Two inks meeting at the waist", swatch: "linear-gradient(180deg,#e9d5ff 0 54%,#f472b6 54%)", category: "custom", usesColors: true },
  { id: "tide", label: "Tide", description: "Your colours rolling back and forth", swatch: "linear-gradient(90deg,#a78bfa,#5eead4,#a78bfa)", category: "custom", usesColors: true },
  { id: "spotlight", label: "Spotlight", description: "A pool of light drifting over the letters", swatch: "radial-gradient(circle,#f9a8d4,#a78bfa)", category: "custom", usesColors: true },
  { id: "heartbeat", label: "Heartbeat", description: "A gradient that beats twice and rests", swatch: "linear-gradient(90deg,#fb7185,#f472b6)", category: "custom", usesColors: true },
  { id: "lifted", label: "Lifted", description: "Floats on a soft coloured shadow", swatch: "#c4b5fd", category: "custom", usesColors: true },
  { id: "letterpress", label: "Letterpress", description: "Pressed into the card", swatch: "#e2e8f0", category: "custom", usesColors: true },
  { id: "arcade", label: "Arcade", description: "Pixel shadow that blinks like a cabinet", swatch: "#fde047", category: "retro", usesColors: true },
  { id: "prism", label: "Prism", description: "Hard spectrum bands sliding through", swatch: "linear-gradient(90deg,#f472b6,#facc15,#4ade80,#38bdf8,#a78bfa)", category: "spectrum" },
  { id: "opal", label: "Opal", description: "Milky iridescence with a pink fire", swatch: "linear-gradient(120deg,#fdf4ff,#c7d2fe,#99f6e4,#fbcfe8)", category: "spectrum" },
  { id: "nebula", label: "Nebula", description: "Magenta and blue clouds drifting", swatch: "linear-gradient(90deg,#c026d3,#3b82f6)", category: "spectrum" },
  { id: "rose-gold", label: "Rose Gold", description: "Blush metal with a passing glint", swatch: "linear-gradient(180deg,#ffe4e6,#e8a0a8,#b76e79)", category: "metal" },
  { id: "platinum", label: "Platinum", description: "Cool polished silver, glinting", swatch: "linear-gradient(180deg,#f8fafc,#94a3b8,#e2e8f0)", category: "metal" },
  { id: "bronze", label: "Bronze", description: "Warm cast bronze", swatch: "linear-gradient(180deg,#fed7aa,#b45309,#fdba74)", category: "metal" },
  { id: "magma", label: "Magma", description: "Glowing cracks flowing through rock", swatch: "linear-gradient(90deg,#f87171,#fde047,#f87171)", category: "elemental" },
  { id: "electric", label: "Electric", description: "Flickering charged cyan", swatch: "#67e8f9", category: "elemental" },
  { id: "verdant", label: "Verdant", description: "Fresh leaf greens in the breeze", swatch: "linear-gradient(90deg,#bbf7d0,#4ade80,#a3e635)", category: "elemental" },
  { id: "moonlight", label: "Moonlight", description: "Pale silver under a soft halo", swatch: "#e0e7ff", category: "elemental" },
  { id: "synthwave", label: "Synthwave", description: "Sunset chrome split by a horizon", swatch: "linear-gradient(180deg,#fef08a,#f472b6,#818cf8)", category: "retro" },
  { id: "y2k", label: "Y2K Chrome", description: "Glossy bubble-blue chrome", swatch: "linear-gradient(180deg,#e0f2fe,#0284c7,#f0f9ff)", category: "retro" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type NameEffectId = (typeof NAME_EFFECT_OPTIONS)[number]["id"];

export const NAME_FONT_OPTIONS = [
  { id: "default", label: "Interface", description: "Clean geometric sans", swatch: "#e2e8f0" },
  { id: "serif", label: "Voice", description: "Editorial serif warmth", swatch: "#e2e8f0" },
  { id: "italic", label: "Elegant", description: "Light serif italic", swatch: "#e2e8f0" },
  { id: "smallcaps", label: "Scholar", description: "Classical small capitals", swatch: "#e2e8f0" },
  { id: "display", label: "Display", description: "Bold headline voice", swatch: "#e2e8f0" },
  { id: "heavy", label: "Heavy", description: "Black-weight and tight", swatch: "#e2e8f0" },
  { id: "wide", label: "Wide", description: "Uppercase, wide-tracked", swatch: "#e2e8f0" },
  { id: "rounded", label: "Rounded", description: "Friendly soft corners", swatch: "#e2e8f0" },
  { id: "mono", label: "Instrument", description: "Technical fixed-width", swatch: "#e2e8f0" },
  { id: "typewriter", label: "Typewriter", description: "Inked slab keys", swatch: "#e2e8f0" },
  { id: "airy", label: "Airy", description: "Light weight, open tracking", swatch: "#e2e8f0" },
  { id: "poster", label: "Poster", description: "Tight uppercase headline", swatch: "#e2e8f0" },
  { id: "inscription", label: "Inscription", description: "Carved serif capitals", swatch: "#e2e8f0" },
  { id: "flourish", label: "Flourish", description: "Bold serif italic", swatch: "#e2e8f0" },
  { id: "couture", label: "Couture", description: "High-contrast fashion serif", swatch: "#e2e8f0" },
  { id: "terminal", label: "Terminal", description: "Uppercase console type", swatch: "#e2e8f0" },
  { id: "handwritten", label: "Handwritten", description: "Casual marker hand", swatch: "#e2e8f0" },
  { id: "calligraphy", label: "Calligraphy", description: "Formal flowing script", swatch: "#e2e8f0" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type NameFontId = (typeof NAME_FONT_OPTIONS)[number]["id"];

export const CARD_RADIUS_OPTIONS = [
  { id: "sharp", label: "Sharp", description: "Crisp 10px corners", swatch: "#4c4669" },
  { id: "soft", label: "Soft", description: "Balanced 16px corners", swatch: "#4c4669" },
  { id: "round", label: "Round", description: "Aloft 20px corners", swatch: "#4c4669" },
  { id: "plush", label: "Plush", description: "Pillowy 30px corners", swatch: "#4c4669" },
] as const satisfies readonly ProfileStyleOptionMeta[];

export type CardRadius = (typeof CARD_RADIUS_OPTIONS)[number]["id"];

export type LayoutDensity = "spacious" | "compact";

export const CUSTOM_TAG_ICONS = [
  "sparkles", "flame", "book", "headphones", "coffee", "code", "star", "moon", "compass",
  "zap", "heart", "trophy", "brain", "pencil", "music", "gamepad", "leaf", "rocket", "crown",
  "feather", "globe", "palette", "atom", "flask", "cap", "target", "sun", "cloud", "cat",
  "ghost", "gem", "shield", "swords", "dumbbell", "clover", "infinity",
] as const;

export type CustomTagIconId = (typeof CUSTOM_TAG_ICONS)[number];

export interface ProfileCustomTag {
  icon: CustomTagIconId;
  text: string;
}

// ─── Colour Palettes ─────────────────────────────────────────────────────────

export interface ProfileTwoTonePair {
  readonly id: string;
  readonly label: string;
  readonly primary: string;
  readonly secondary: string;
  readonly family: string;
}

export const PROFILE_PALETTE_FAMILIES: readonly ProfileOptionCategory[] = [
  { id: "dusk", label: "Dusk" },
  { id: "ocean", label: "Ocean" },
  { id: "forest", label: "Forest" },
  { id: "ember", label: "Ember" },
  { id: "bloom", label: "Bloom" },
  { id: "mono", label: "Monochrome" },
  { id: "daylight", label: "Daylight" },
];

export const PROFILE_TWO_TONE_PAIRS: readonly ProfileTwoTonePair[] = [
  // Dusk
  { id: "aloft-dusk", label: "Aloft Dusk", primary: "#201b38", secondary: "#141122", family: "dusk" },
  { id: "midnight-iris", label: "Midnight Iris", primary: "#261c4f", secondary: "#120e24", family: "dusk" },
  { id: "royal-indigo", label: "Royal Indigo", primary: "#1d275c", secondary: "#0d1229", family: "dusk" },
  { id: "amethyst", label: "Amethyst", primary: "#3b1d5e", secondary: "#170b28", family: "dusk" },
  { id: "violet-hour", label: "Violet Hour", primary: "#2e1a4a", secondary: "#1a1030", family: "dusk" },
  { id: "starless", label: "Starless", primary: "#171a33", secondary: "#0a0b17", family: "dusk" },
  { id: "monarch", label: "Monarch", primary: "#2a1245", secondary: "#0e0618", family: "dusk" },
  // Ocean
  { id: "cyber-teal", label: "Cyber Teal", primary: "#0f313e", secondary: "#091722", family: "ocean" },
  { id: "ocean-abyss", label: "Ocean Abyss", primary: "#102d4c", secondary: "#091526", family: "ocean" },
  { id: "lagoon", label: "Lagoon", primary: "#0b3b44", secondary: "#052026", family: "ocean" },
  { id: "deep-current", label: "Deep Current", primary: "#0c2a3f", secondary: "#06121c", family: "ocean" },
  { id: "storm-blue", label: "Storm Blue", primary: "#1c2a3e", secondary: "#0d141e", family: "ocean" },
  { id: "glacier-night", label: "Glacier Night", primary: "#16324a", secondary: "#0b1a28", family: "ocean" },
  // Forest
  { id: "aurora-pine", label: "Aurora Pine", primary: "#123832", secondary: "#0a1b1b", family: "forest" },
  { id: "moss", label: "Moss", primary: "#1f3317", secondary: "#0f190b", family: "forest" },
  { id: "jade-temple", label: "Jade Temple", primary: "#0f3b2e", secondary: "#071d17", family: "forest" },
  { id: "evergreen", label: "Evergreen", primary: "#163226", secondary: "#0a1712", family: "forest" },
  { id: "olive-grove", label: "Olive Grove", primary: "#2c3119", secondary: "#14170b", family: "forest" },
  { id: "fern-shade", label: "Fern Shade", primary: "#183a2a", secondary: "#0c1c15", family: "forest" },
  // Ember
  { id: "obsidian-amber", label: "Obsidian Amber", primary: "#332211", secondary: "#140f0a", family: "ember" },
  { id: "crimson-velvet", label: "Crimson Velvet", primary: "#441522", secondary: "#190b10", family: "ember" },
  { id: "volcanic", label: "Volcanic", primary: "#3d1a10", secondary: "#170a06", family: "ember" },
  { id: "rust", label: "Rust", primary: "#3f2015", secondary: "#1a0d08", family: "ember" },
  { id: "garnet", label: "Garnet", primary: "#3a0f1b", secondary: "#16060b", family: "ember" },
  { id: "cocoa", label: "Cocoa", primary: "#2f2018", secondary: "#140d09", family: "ember" },
  // Bloom
  { id: "sakura-plum", label: "Sakura Plum", primary: "#431c39", secondary: "#1a0d19", family: "bloom" },
  { id: "orchid", label: "Orchid", primary: "#3d1846", secondary: "#1a0a1f", family: "bloom" },
  { id: "rose-noir", label: "Rose Noir", primary: "#3e1426", secondary: "#180810", family: "bloom" },
  { id: "fuchsia-night", label: "Fuchsia Night", primary: "#4a0f3c", secondary: "#1e0618", family: "bloom" },
  { id: "berry", label: "Berry", primary: "#36122f", secondary: "#160714", family: "bloom" },
  { id: "peony", label: "Peony", primary: "#47213b", secondary: "#1f0e1a", family: "bloom" },
  // Mono
  { id: "slate-mist", label: "Slate Mist", primary: "#252936", secondary: "#141720", family: "mono" },
  { id: "graphite", label: "Graphite", primary: "#232326", secondary: "#111113", family: "mono" },
  { id: "onyx", label: "Onyx", primary: "#16161a", secondary: "#08080a", family: "mono" },
  { id: "ash", label: "Ash", primary: "#2d2b2a", secondary: "#161514", family: "mono" },
  { id: "gunmetal", label: "Gunmetal", primary: "#22282e", secondary: "#101317", family: "mono" },
  { id: "inkstone", label: "Inkstone", primary: "#1b1d24", secondary: "#0c0d11", family: "mono" },
  // Daylight
  { id: "pearl-day", label: "Pearl Day", primary: "#f3f2f8", secondary: "#e4e2f0", family: "daylight" },
  { id: "warm-parchment", label: "Warm Parchment", primary: "#f6efe2", secondary: "#eae0cd", family: "daylight" },
  { id: "cloud-blossom", label: "Cloud Blossom", primary: "#fcecf4", secondary: "#e8eefc", family: "daylight" },
  { id: "matcha-cream", label: "Matcha Cream", primary: "#eaf5ee", secondary: "#dcebe4", family: "daylight" },
  { id: "sky-linen", label: "Sky Linen", primary: "#eaf3fb", secondary: "#dbe8f5", family: "daylight" },
  { id: "lavender-milk", label: "Lavender Milk", primary: "#f1edfb", secondary: "#e2dbf5", family: "daylight" },
  { id: "peach-cream", label: "Peach Cream", primary: "#fdf0e8", secondary: "#f6ded0", family: "daylight" },
  { id: "lemon-sorbet", label: "Lemon Sorbet", primary: "#fbf8e6", secondary: "#f1ebc8", family: "daylight" },
  { id: "mint-frost", label: "Mint Frost", primary: "#e9f8f6", secondary: "#d5efeb", family: "daylight" },
  { id: "rose-quartz", label: "Rose Quartz", primary: "#fbeef0", secondary: "#f3dbe0", family: "daylight" },
];

/** Accent swatches that read on dark card surfaces. */
export const ACCENT_SWATCHES_DARK: readonly string[] = [
  "#a78bfa", "#c4b5fd", "#818cf8", "#60a5fa", "#38bdf8", "#22d3ee", "#2dd4bf", "#35e2b5",
  "#4ade80", "#a3e635", "#facc15", "#fbbf24", "#fb923c", "#f87171", "#fb7185", "#f472b6",
  "#e879f9", "#f0abfc", "#fda4af", "#fde68a", "#bae6fd", "#99f6e4", "#e2e8f0", "#ffffff",
];

/** Accent swatches that read on light card surfaces. */
export const ACCENT_SWATCHES_LIGHT: readonly string[] = [
  "#5b21b6", "#6d28d9", "#4338ca", "#1d4ed8", "#0369a1", "#0e7490", "#0f766e", "#047857",
  "#15803d", "#4d7c0f", "#a16207", "#b45309", "#c2410c", "#b91c1c", "#be123c", "#be185d",
  "#a21caf", "#86198f", "#9f1239", "#78350f", "#1e3a8a", "#134e4a", "#334155", "#0f172a",
];

// ─── Style Config ────────────────────────────────────────────────────────────

export type ProfilePresetId =
  | "default-aloft"
  | "midnight-sakura"
  | "cyber-neon"
  | "solar-eclipse"
  | "aurora-borealis"
  | "gilded-arcane"
  | "deep-ocean"
  | "sakura-velvet"
  | "obsidian-gold"
  | "cotton-candy-cloud"
  | "shadow-monarch"
  | "dragon-keep"
  | "spirit-grove"
  | "fox-shrine"
  | "starlit-witch"
  | "autumn-library"
  | "forest-sylph"
  | "lotus-pond"
  | "frostbound"
  | "desert-mirage"
  | "thunder-peak"
  | "lunar-tide"
  | "galaxy-drifter"
  | "nebula-rose"
  | "comet-chaser"
  | "synthwave-drive"
  | "matrix-operator"
  | "neon-arcade"
  | "hologram-idol"
  | "circuit-sage"
  | "lofi-night"
  | "coffee-shop"
  | "rainy-study"
  | "graduation-day"
  | "midnight-focus"
  | "strawberry-milk"
  | "matcha-latte"
  | "sky-castle"
  | "lavender-dream"
  | "lemon-zest";

export interface ProfileStyleConfig {
  presetId?: ProfilePresetId | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string | null;
  cardStyle: ProfileCardStyle;
  borderStyle: ProfileBorderStyle;
  cardRadius: CardRadius;
  surfaceOpacity: number;
  avatarShape: ProfileAvatarShape;
  avatarDecoration: AvatarDecorationId;
  profileEffect: ProfileEffectId;
  effectDensity: EffectDensity;
  motionSpeed: MotionSpeed;
  bannerMode: BannerMode;
  bannerAnimated: BannerAnimatedId;
  bannerGradient: BannerGradientConfig;
  bannerPattern: BannerPatternId;
  bannerPatternOpacity: number;
  bannerPatternMotion: boolean;
  bannerPosition: BannerPosition;
  backgroundEffect: BackgroundEffectId;
  backgroundImageUrl: string | null;
  backgroundBlur: number;
  backgroundDim: number;
  nameEffect: NameEffectId;
  nameFont: NameFontId;
  nameColor: string | null;
  nameColorEnd: string | null;
  pronouns: string;
  customTag: ProfileCustomTag | null;
  statusEmoji: string;
  statusText: string;
  featuredBadges: string[];
  layoutDensity: LayoutDensity;
}

export interface ProfileStylePreset {
  readonly id: ProfilePresetId;
  readonly label: string;
  readonly description: string;
  readonly collection: string;
  readonly swatch: string;
  readonly accentPreview: string;
  readonly style: ProfileStyleConfig;
}

export const DEFAULT_PROFILE_STYLE: ProfileStyleConfig = {
  presetId: "default-aloft",
  primaryColor: "#201b38",
  secondaryColor: "#141122",
  accentColor: null,
  cardStyle: "solid",
  borderStyle: "subtle",
  cardRadius: "round",
  surfaceOpacity: 94,
  avatarShape: "circle",
  avatarDecoration: "none",
  profileEffect: "none",
  effectDensity: "balanced",
  motionSpeed: "normal",
  bannerMode: "gradient",
  bannerAnimated: "aurora-waves",
  bannerGradient: {
    from: "#31245c",
    via: "#251c48",
    to: "#18132d",
    angle: 135,
  },
  bannerPattern: "none",
  bannerPatternOpacity: 34,
  bannerPatternMotion: false,
  bannerPosition: "center",
  backgroundEffect: "none",
  backgroundImageUrl: null,
  backgroundBlur: 8,
  backgroundDim: 60,
  nameEffect: "solid",
  nameFont: "default",
  nameColor: null,
  nameColorEnd: null,
  pronouns: "",
  customTag: null,
  statusEmoji: "",
  statusText: "",
  featuredBadges: [],
  layoutDensity: "spacious",
};

// ─── Curated Presets ─────────────────────────────────────────────────────────

export const PROFILE_PRESET_COLLECTIONS: readonly ProfileOptionCategory[] = [
  { id: "signature", label: "Signature" },
  { id: "fantasy", label: "Fantasy" },
  { id: "nature", label: "Nature" },
  { id: "cosmic", label: "Cosmic" },
  { id: "neon", label: "Neon" },
  { id: "cozy", label: "Cozy Study" },
  { id: "daylight", label: "Daylight" },
];

type PresetLook = Partial<Omit<ProfileStyleConfig, "presetId">> &
  Pick<ProfileStyleConfig, "primaryColor" | "secondaryColor">;

function preset(
  id: ProfilePresetId,
  label: string,
  description: string,
  collection: string,
  accentPreview: string,
  look: PresetLook
): ProfileStylePreset {
  return {
    id,
    label,
    description,
    collection,
    swatch: look.primaryColor,
    accentPreview,
    style: {
      ...DEFAULT_PROFILE_STYLE,
      ...look,
      bannerGradient: { ...(look.bannerGradient ?? DEFAULT_PROFILE_STYLE.bannerGradient) },
      featuredBadges: [],
      presetId: id,
    },
  };
}

export const PROFILE_STYLE_PRESETS: readonly ProfileStylePreset[] = [
  // ── Signature ──
  {
    id: "default-aloft",
    label: "Default Aloft",
    description: "Quiet iris dusk with crisp Aloft framing",
    collection: "signature",
    swatch: "#201b38",
    accentPreview: "#7f68ec",
    style: { ...DEFAULT_PROFILE_STYLE, bannerGradient: { ...DEFAULT_PROFILE_STYLE.bannerGradient } },
  },
  preset("aurora-borealis", "Aurora Borealis", "Polar curtains over a teal night", "signature", "#35e2b5", {
    primaryColor: "#123832", secondaryColor: "#0a1b1b", cardStyle: "aurora-glass", borderStyle: "prismatic",
    avatarDecoration: "aurora-ring", profileEffect: "aurora-curtain", bannerMode: "animated", bannerAnimated: "northern-lights",
    bannerGradient: { from: "#15655a", via: "#09434e", to: "#49269c", angle: 135 }, bannerPattern: "waves", bannerPatternOpacity: 22,
    backgroundEffect: "aurora-veil", nameEffect: "aurora", nameFont: "default", nameColor: "#5eead4", nameColorEnd: "#a78bfa", accentColor: "#5eead4",
  }),
  preset("gilded-arcane", "Gilded Arcane", "Gold leaf, laurels and a starlit crown", "signature", "#eab308", {
    primaryColor: "#261c4f", secondaryColor: "#120e24", cardStyle: "velvet", borderStyle: "gilded", avatarShape: "hex",
    avatarDecoration: "gilded-laurel", profileEffect: "sparkle-dust", bannerMode: "animated", bannerAnimated: "void-nebula",
    bannerGradient: { from: "#312e81", via: "#4c1d95", to: "#120e24", angle: 135 }, bannerPattern: "diamonds", bannerPatternOpacity: 20,
    backgroundEffect: "starlight", nameEffect: "gold-foil", nameFont: "smallcaps", nameColor: "#fef08a", nameColorEnd: "#f59e0b", accentColor: "#fcd34d",
  }),
  preset("obsidian-gold", "Obsidian Gold", "Black glass, gold rules and falling stars", "signature", "#f2cc1f", {
    primaryColor: "#1e1b2e", secondaryColor: "#0d0c14", cardStyle: "midnight", borderStyle: "ornate", avatarShape: "squircle",
    avatarDecoration: "starlight-crown", profileEffect: "shooting-stars", bannerMode: "animated", bannerAnimated: "starfield-drift",
    bannerGradient: { from: "#1f1c2c", via: "#2d2542", to: "#0d0c14", angle: 150 }, bannerPattern: "diagonal", bannerPatternOpacity: 18,
    backgroundEffect: "vignette", nameEffect: "shimmer", nameFont: "display", nameColor: "#fde68a", nameColorEnd: "#eab308", accentColor: "#fde68a",
  }),
  preset("solar-eclipse", "Solar Eclipse", "Black sun, burning corona, rising embers", "signature", "#f59e0b", {
    primaryColor: "#332211", secondaryColor: "#140f0a", cardStyle: "midnight", borderStyle: "ember",
    avatarDecoration: "eclipse-corona", profileEffect: "floating-embers", bannerMode: "animated", bannerAnimated: "eclipse",
    bannerGradient: { from: "#7c2d12", via: "#451a03", to: "#140f0a", angle: 145 }, bannerPattern: "topo", bannerPatternOpacity: 20,
    backgroundEffect: "radial-spotlight", nameEffect: "ember", nameFont: "display", nameColor: "#fde047", nameColorEnd: "#f97316", accentColor: "#fbbf24",
  }),
  preset("deep-ocean", "Deep Ocean", "Sunlit caustics and pearl bubbles", "signature", "#40bafb", {
    primaryColor: "#102d4c", secondaryColor: "#091526", cardStyle: "frosted", borderStyle: "gradient",
    avatarDecoration: "tidal-ring", profileEffect: "rising-bubbles", bannerMode: "animated", bannerAnimated: "ocean-caustics",
    bannerGradient: { from: "#0c4a6e", via: "#0e7490", to: "#091526", angle: 140 }, bannerPattern: "scales", bannerPatternOpacity: 20,
    backgroundEffect: "wave-lines", nameEffect: "ocean-flow", nameFont: "rounded", nameColor: "#bae6fd", nameColorEnd: "#38bdf8", accentColor: "#7dd3fc",
  }),
  // ── Fantasy ──
  preset("midnight-sakura", "Midnight Sakura", "Plum velvet night with drifting petals", "fantasy", "#f472b6", {
    primaryColor: "#431c39", secondaryColor: "#1a0d19", cardStyle: "velvet", borderStyle: "glow",
    avatarDecoration: "sakura-petals", profileEffect: "falling-petals", bannerMode: "animated", bannerAnimated: "sakura-breeze",
    bannerGradient: { from: "#6d1b49", via: "#431c39", to: "#1a0d19", angle: 135 }, bannerPattern: "blossoms", bannerPatternOpacity: 22,
    backgroundEffect: "mesh-glow", nameEffect: "sakura", nameFont: "serif", nameColor: "#fbcfe8", nameColorEnd: "#f472b6", accentColor: "#f9a8d4",
  }),
  preset("shadow-monarch", "Shadow Monarch", "Rise. Umbral crown and violet mist", "fantasy", "#a78bfa", {
    primaryColor: "#1a0d2e", secondaryColor: "#08040f", cardStyle: "midnight", borderStyle: "pulse", avatarShape: "shield",
    avatarDecoration: "shadow-monarch", profileEffect: "spirit-wisps", bannerMode: "animated", bannerAnimated: "void-nebula",
    bannerGradient: { from: "#1e1b4b", via: "#4c1d95", to: "#08040f", angle: 160 }, bannerPattern: "hex", bannerPatternOpacity: 16,
    backgroundEffect: "nebula-cloud", nameEffect: "pulse-glow", nameFont: "wide", nameColor: "#c4b5fd", nameColorEnd: "#7c3aed", accentColor: "#a78bfa",
  }),
  preset("dragon-keep", "Dragon Keep", "Jade scales, beating wings, ember sky", "fantasy", "#5eead4", {
    primaryColor: "#0f3b2e", secondaryColor: "#071d17", cardStyle: "carbon", borderStyle: "gilded", avatarShape: "pentagon",
    avatarDecoration: "dragon-wings", profileEffect: "phoenix-ash", bannerMode: "animated", bannerAnimated: "ember-flow",
    bannerGradient: { from: "#064e3b", via: "#0f766e", to: "#071d17", angle: 135 }, bannerPattern: "scales", bannerPatternOpacity: 26,
    backgroundEffect: "edge-glow", nameEffect: "gold-foil", nameFont: "smallcaps", nameColor: "#99f6e4", nameColorEnd: "#fbbf24", accentColor: "#5eead4",
  }),
  preset("spirit-grove", "Spirit Grove", "Wisps drifting through a moonlit wood", "fantasy", "#67e8f9", {
    primaryColor: "#0c2a3f", secondaryColor: "#06121c", cardStyle: "glass", borderStyle: "frost",
    avatarDecoration: "rune-circle", profileEffect: "spirit-wisps", bannerMode: "animated", bannerAnimated: "pine-mist",
    bannerGradient: { from: "#134e4a", via: "#0c2a3f", to: "#06121c", angle: 170 }, bannerPattern: "constellation", bannerPatternOpacity: 24,
    backgroundEffect: "bokeh", nameEffect: "frost", nameFont: "italic", nameColor: "#a5f3fc", nameColorEnd: "#67e8f9", accentColor: "#67e8f9",
  }),
  preset("fox-shrine", "Fox Shrine", "Lanterns, maple leaves and a kitsune", "fantasy", "#fb923c", {
    primaryColor: "#3d1a10", secondaryColor: "#170a06", cardStyle: "ink-wash", borderStyle: "double", avatarShape: "squircle",
    avatarDecoration: "fox-ears", profileEffect: "sky-lanterns", bannerMode: "animated", bannerAnimated: "golden-hour",
    bannerGradient: { from: "#9a3412", via: "#3d1a10", to: "#170a06", angle: 160 }, bannerPattern: "scales", bannerPatternOpacity: 18,
    backgroundEffect: "light-leak", nameEffect: "sunset", nameFont: "serif", nameColor: "#fed7aa", nameColorEnd: "#fb923c", accentColor: "#fdba74",
  }),
  preset("starlit-witch", "Starlit Witch", "Crescent moon, sigils and fairy dust", "fantasy", "#e879f9", {
    primaryColor: "#2e1a4a", secondaryColor: "#1a1030", cardStyle: "satin", borderStyle: "spectrum", avatarShape: "flower",
    avatarDecoration: "arcane-sigil", profileEffect: "fairy-dust", bannerMode: "animated", bannerAnimated: "galaxy-swirl",
    bannerGradient: { from: "#581c87", via: "#2e1a4a", to: "#1a1030", angle: 135 }, bannerPattern: "stars", bannerPatternOpacity: 30,
    backgroundEffect: "constellation-map", nameEffect: "galaxy", nameFont: "italic", nameColor: "#f0abfc", nameColorEnd: "#818cf8", accentColor: "#f0abfc",
  }),
  // ── Nature ──
  preset("forest-sylph", "Forest Sylph", "Emerald leaves and woodland fireflies", "nature", "#4def77", {
    primaryColor: "#163226", secondaryColor: "#0a1712", cardStyle: "gradient", borderStyle: "glow", avatarShape: "flower",
    avatarDecoration: "leaf-sylph", profileEffect: "fireflies", bannerMode: "animated", bannerAnimated: "pine-mist",
    bannerGradient: { from: "#14532d", via: "#163226", to: "#0a1712", angle: 150 }, bannerPattern: "topo", bannerPatternOpacity: 18,
    backgroundEffect: "bokeh", nameEffect: "gradient", nameFont: "rounded", nameColor: "#bbf7d0", nameColorEnd: "#4ade80", accentColor: "#86efac",
  }),
  preset("autumn-library", "Autumn Library", "Maple leaves past a reading-room window", "nature", "#ea580c", {
    primaryColor: "#3f2015", secondaryColor: "#1a0d08", cardStyle: "paper", borderStyle: "stitched", avatarShape: "rounded",
    avatarDecoration: "autumn-maple", profileEffect: "autumn-leaves", bannerMode: "animated", bannerAnimated: "golden-hour",
    bannerGradient: { from: "#9a3412", via: "#78350f", to: "#1a0d08", angle: 160 }, bannerPattern: "bricks", bannerPatternOpacity: 16,
    backgroundEffect: "paper-fibre", nameEffect: "ember", nameFont: "serif", nameColor: "#fed7aa", nameColorEnd: "#ea580c", accentColor: "#fdba74",
  }),
  preset("lotus-pond", "Lotus Pond", "Ripples and blossoms on still water", "nature", "#f9a8d4", {
    primaryColor: "#0b3b44", secondaryColor: "#052026", cardStyle: "frosted", borderStyle: "gradient",
    avatarDecoration: "lotus-bloom", profileEffect: "zen-ripples", bannerMode: "animated", bannerAnimated: "tropical-lagoon",
    bannerGradient: { from: "#0e7490", via: "#0b3b44", to: "#052026", angle: 160 }, bannerPattern: "rings", bannerPatternOpacity: 18,
    backgroundEffect: "ripple-rings", nameEffect: "gradient", nameFont: "italic", nameColor: "#fbcfe8", nameColorEnd: "#5eead4", accentColor: "#f9a8d4",
  }),
  preset("frostbound", "Frostbound", "Glacier light and a snowy hush", "nature", "#bae6fd", {
    primaryColor: "#16324a", secondaryColor: "#0b1a28", cardStyle: "frosted", borderStyle: "frost", avatarShape: "hex",
    avatarDecoration: "frost-crystal", profileEffect: "snowfall", bannerMode: "animated", bannerAnimated: "glacier",
    bannerGradient: { from: "#0369a1", via: "#16324a", to: "#0b1a28", angle: 170 }, bannerPattern: "hex", bannerPatternOpacity: 18,
    backgroundEffect: "prism-veil", nameEffect: "frost", nameFont: "wide", nameColor: "#e0f2fe", nameColorEnd: "#38bdf8", accentColor: "#bae6fd",
  }),
  preset("desert-mirage", "Desert Mirage", "Heat haze over endless dunes", "nature", "#fbbf24", {
    primaryColor: "#332211", secondaryColor: "#140f0a", cardStyle: "satin", borderStyle: "gilded", avatarShape: "diamond",
    avatarDecoration: "sunflower-halo", profileEffect: "solar-rays", bannerMode: "animated", bannerAnimated: "desert-dunes",
    bannerGradient: { from: "#c2410c", via: "#92400e", to: "#140f0a", angle: 170 }, bannerPattern: "chevron", bannerPatternOpacity: 14,
    backgroundEffect: "sunburst", nameEffect: "gold-foil", nameFont: "display", nameColor: "#fde68a", nameColorEnd: "#f59e0b", accentColor: "#fcd34d",
  }),
  preset("thunder-peak", "Thunder Peak", "Storm cloud, rain and a crack of light", "nature", "#facc15", {
    primaryColor: "#1c2a3e", secondaryColor: "#0d141e", cardStyle: "brushed-metal", borderStyle: "neon", avatarShape: "octagon",
    avatarDecoration: "storm-cloud", profileEffect: "thunderstorm", bannerMode: "animated", bannerAnimated: "storm-front",
    bannerGradient: { from: "#334155", via: "#1c2a3e", to: "#0d141e", angle: 180 }, bannerPattern: "zigzag", bannerPatternOpacity: 14,
    backgroundEffect: "vignette", nameEffect: "chrome", nameFont: "heavy", nameColor: "#e2e8f0", nameColorEnd: "#facc15", accentColor: "#fde047",
  }),
  // ── Cosmic ──
  preset("lunar-tide", "Lunar Tide", "Moon path over a silver sea", "cosmic", "#c7d2fe", {
    primaryColor: "#171a33", secondaryColor: "#0a0b17", cardStyle: "glass", borderStyle: "chrome",
    avatarDecoration: "crescent-moon", profileEffect: "moonbeams", bannerMode: "animated", bannerAnimated: "ocean-horizon",
    bannerGradient: { from: "#1e3a8a", via: "#171a33", to: "#0a0b17", angle: 180 }, bannerPattern: "waves", bannerPatternOpacity: 16,
    backgroundEffect: "starlight", nameEffect: "chrome", nameFont: "italic", nameColor: "#e0e7ff", nameColorEnd: "#a5b4fc", accentColor: "#c7d2fe",
  }),
  preset("galaxy-drifter", "Galaxy Drifter", "A spiral of stardust and planets", "cosmic", "#8b5cf6", {
    primaryColor: "#1d275c", secondaryColor: "#0d1229", cardStyle: "holographic", borderStyle: "spectrum",
    avatarDecoration: "galaxy-spiral", profileEffect: "galaxy-dust", bannerMode: "animated", bannerAnimated: "deep-space",
    bannerGradient: { from: "#312e81", via: "#1d275c", to: "#0d1229", angle: 135 }, bannerPattern: "constellation", bannerPatternOpacity: 26,
    backgroundEffect: "orbit-rings", nameEffect: "galaxy", nameFont: "wide", nameColor: "#c4b5fd", nameColorEnd: "#f0abfc", accentColor: "#c4b5fd",
  }),
  preset("nebula-rose", "Nebula Rose", "Pink nebula blooming in the void", "cosmic", "#f472b6", {
    primaryColor: "#36122f", secondaryColor: "#160714", cardStyle: "opal", borderStyle: "prismatic", avatarShape: "flower",
    avatarDecoration: "orbit-spark", profileEffect: "nebula-drift", bannerMode: "animated", bannerAnimated: "cosmic-rose",
    bannerGradient: { from: "#86198f", via: "#36122f", to: "#160714", angle: 135 }, bannerPattern: "stars", bannerPatternOpacity: 28,
    backgroundEffect: "nebula-cloud", nameEffect: "holographic", nameFont: "serif", nameColor: "#fbcfe8", nameColorEnd: "#f472b6", accentColor: "#f9a8d4",
  }),
  preset("comet-chaser", "Comet Chaser", "One bright comet tearing the dark", "cosmic", "#67e8f9", {
    primaryColor: "#0c2a3f", secondaryColor: "#06121c", cardStyle: "midnight", borderStyle: "glow", avatarShape: "squircle",
    avatarDecoration: "constellation", profileEffect: "comet-trail", bannerMode: "animated", bannerAnimated: "alpine-night",
    bannerGradient: { from: "#0f172a", via: "#0c2a3f", to: "#06121c", angle: 180 }, bannerPattern: "none",
    backgroundEffect: "constellation-map", nameEffect: "neon-glow", nameFont: "default", nameColor: "#a5f3fc", nameColorEnd: "#22d3ee", accentColor: "#67e8f9",
  }),
  // ── Neon ──
  preset("cyber-neon", "Cyber Neon", "HUD reticle and synthetic rain", "neon", "#22d3ee", {
    primaryColor: "#0f313e", secondaryColor: "#091722", cardStyle: "glass", borderStyle: "neon", avatarShape: "squircle",
    avatarDecoration: "cyber-hud", profileEffect: "cyber-rain", bannerMode: "animated", bannerAnimated: "cyber-grid",
    bannerGradient: { from: "#083344", via: "#164e63", to: "#4a044e", angle: 120 }, bannerPattern: "circuit", bannerPatternOpacity: 22,
    backgroundEffect: "grid-fade", nameEffect: "neon-glow", nameFont: "mono", nameColor: "#38bdf8", nameColorEnd: "#35e2b5", accentColor: "#22d3ee",
  }),
  preset("synthwave-drive", "Synthwave Drive", "Striped sun and an endless grid", "neon", "#f472b6", {
    primaryColor: "#2a1245", secondaryColor: "#0e0618", cardStyle: "gradient", borderStyle: "spectrum", avatarShape: "diamond",
    avatarDecoration: "glitch-frame", profileEffect: "star-twinkle", bannerMode: "animated", bannerAnimated: "synthwave-sunset",
    bannerGradient: { from: "#be185d", via: "#7e22ce", to: "#0e0618", angle: 180 }, bannerPattern: "scanlines", bannerPatternOpacity: 20,
    backgroundEffect: "sunburst", nameEffect: "vaporwave", nameFont: "wide", nameColor: "#f9a8d4", nameColorEnd: "#22d3ee", accentColor: "#f472b6",
  }),
  preset("matrix-operator", "Matrix Operator", "Green glyphs falling through the dark", "neon", "#4ade80", {
    primaryColor: "#0b1a12", secondaryColor: "#040a06", cardStyle: "carbon", borderStyle: "pixel", avatarShape: "rounded",
    avatarDecoration: "data-orbit", profileEffect: "matrix-code", bannerMode: "animated", bannerAnimated: "matrix-rain",
    bannerGradient: { from: "#052e16", via: "#0b1a12", to: "#040a06", angle: 180 }, bannerPattern: "grid", bannerPatternOpacity: 14,
    backgroundEffect: "dot-fade", nameEffect: "toxic", nameFont: "mono", nameColor: "#86efac", nameColorEnd: "#22c55e", accentColor: "#4ade80",
  }),
  preset("neon-arcade", "Neon Arcade", "Pixel hearts and scanlined glow", "neon", "#f0abfc", {
    primaryColor: "#1d1440", secondaryColor: "#0c0820", cardStyle: "solid", borderStyle: "pixel", avatarShape: "octagon",
    avatarDecoration: "pixel-frame", profileEffect: "data-motes", bannerMode: "animated", bannerAnimated: "arcade-pulse",
    bannerGradient: { from: "#312e81", via: "#1d1440", to: "#db2777", angle: 135 }, bannerPattern: "checker", bannerPatternOpacity: 12,
    backgroundEffect: "grid-fade", nameEffect: "retro-3d", nameFont: "heavy", nameColor: "#fde047", nameColorEnd: "#f472b6", accentColor: "#f0abfc",
  }),
  preset("hologram-idol", "Hologram Idol", "Projected rings and foil shimmer", "neon", "#a5f3fc", {
    primaryColor: "#1b1d36", secondaryColor: "#0c0d1c", cardStyle: "holographic", borderStyle: "chrome",
    avatarDecoration: "hologram", profileEffect: "holo-foil", bannerMode: "animated", bannerAnimated: "neon-city",
    bannerGradient: { from: "#1e1b4b", via: "#1b1d36", to: "#be185d", angle: 160 }, bannerPattern: "halftone", bannerPatternOpacity: 18,
    backgroundEffect: "holo-sheen", nameEffect: "holographic", nameFont: "rounded", nameColor: "#e0f2fe", nameColorEnd: "#f5d0fe", accentColor: "#a5f3fc",
  }),
  preset("circuit-sage", "Circuit Sage", "Signals racing along gold traces", "neon", "#2dd4bf", {
    primaryColor: "#0f2b2b", secondaryColor: "#061515", cardStyle: "carbon", borderStyle: "dual-tone", avatarShape: "hex",
    avatarDecoration: "circuit-trace", profileEffect: "binary-stream", bannerMode: "animated", bannerAnimated: "cyber-grid",
    bannerGradient: { from: "#134e4a", via: "#0f2b2b", to: "#061515", angle: 135 }, bannerPattern: "circuit", bannerPatternOpacity: 26,
    backgroundEffect: "dot-fade", nameEffect: "gradient", nameFont: "mono", nameColor: "#5eead4", nameColorEnd: "#fde047", accentColor: "#2dd4bf",
  }),
  // ── Cozy Study ──
  preset("lofi-night", "Lo-fi Night", "Headphones on, rooftop city glowing", "cozy", "#c4b5fd", {
    primaryColor: "#241a3f", secondaryColor: "#110c20", cardStyle: "velvet", borderStyle: "glow", avatarShape: "squircle",
    avatarDecoration: "lofi-headphones", profileEffect: "music-notes", bannerMode: "animated", bannerAnimated: "lofi-rooftop",
    bannerGradient: { from: "#4c1d95", via: "#241a3f", to: "#110c20", angle: 160 }, bannerPattern: "grain", bannerPatternOpacity: 30,
    backgroundEffect: "light-leak", nameEffect: "gradient", nameFont: "rounded", nameColor: "#ddd6fe", nameColorEnd: "#f9a8d4", accentColor: "#c4b5fd",
    statusEmoji: "",
  }),
  preset("coffee-shop", "Coffee Shop", "Steam curling off a warm mug", "cozy", "#fbbf24", {
    primaryColor: "#2f2018", secondaryColor: "#140d09", cardStyle: "paper", borderStyle: "stitched", avatarShape: "rounded",
    avatarDecoration: "coffee-steam", profileEffect: "dust-motes", bannerMode: "gradient", bannerAnimated: "golden-hour",
    bannerGradient: { from: "#78350f", via: "#451a03", to: "#1c0f08", angle: 160 }, bannerPattern: "bricks", bannerPatternOpacity: 20,
    backgroundEffect: "paper-fibre", nameEffect: "solid", nameFont: "typewriter", nameColor: "#fde68a", nameColorEnd: "#fbbf24", accentColor: "#fcd34d",
  }),
  preset("rainy-study", "Rainy Study", "Rain on the glass, lamp on the desk", "cozy", "#93c5fd", {
    primaryColor: "#1c2a3e", secondaryColor: "#0d141e", cardStyle: "glass", borderStyle: "subtle", avatarShape: "squircle",
    avatarDecoration: "doodle-margin", profileEffect: "lofi-rain", bannerMode: "animated", bannerAnimated: "rainy-window",
    bannerGradient: { from: "#334155", via: "#1c2a3e", to: "#0d141e", angle: 180 }, bannerPattern: "grain", bannerPatternOpacity: 24,
    backgroundEffect: "bokeh", nameEffect: "solid", nameFont: "serif", nameColor: "#dbeafe", nameColorEnd: "#93c5fd", accentColor: "#93c5fd",
  }),
  preset("graduation-day", "Graduation Day", "Cap in the air, confetti everywhere", "cozy", "#facc15", {
    primaryColor: "#1d275c", secondaryColor: "#0d1229", cardStyle: "satin", borderStyle: "gilded", avatarShape: "shield",
    avatarDecoration: "graduation-cap", profileEffect: "confetti-celebration", bannerMode: "animated", bannerAnimated: "prism-mesh",
    bannerGradient: { from: "#1e3a8a", via: "#4338ca", to: "#a16207", angle: 135 }, bannerPattern: "confetti", bannerPatternOpacity: 26,
    backgroundEffect: "sunburst", nameEffect: "gold-foil", nameFont: "smallcaps", nameColor: "#fef08a", nameColorEnd: "#eab308", accentColor: "#fde047",
  }),
  preset("midnight-focus", "Midnight Focus", "Timer ring sweeping, world on mute", "cozy", "#7f68ec", {
    primaryColor: "#16161a", secondaryColor: "#08080a", cardStyle: "midnight", borderStyle: "pulse", avatarShape: "circle",
    avatarDecoration: "focus-ring", profileEffect: "star-twinkle", bannerMode: "gradient", bannerAnimated: "starfield-drift",
    bannerGradient: { from: "#1e1b4b", via: "#16161a", to: "#08080a", angle: 180 }, bannerPattern: "dots", bannerPatternOpacity: 18,
    backgroundEffect: "radial-spotlight", nameEffect: "pulse-glow", nameFont: "default", nameColor: "#c4b5fd", nameColorEnd: "#35e2b5", accentColor: "#a78bfa",
  }),
  // ── Daylight ──
  preset("cotton-candy-cloud", "Cotton Candy Cloud", "Pastel pearl with prismatic sheen", "daylight", "#7c3aed", {
    primaryColor: "#fcecf4", secondaryColor: "#e8eefc", cardStyle: "opal", borderStyle: "prismatic", surfaceOpacity: 96,
    avatarDecoration: "angel-halo", profileEffect: "prism-shimmer", bannerMode: "animated", bannerAnimated: "candy-cloud",
    bannerGradient: { from: "#fbcfe8", via: "#ddd6fe", to: "#bfdbfe", angle: 125 }, bannerPattern: "stars", bannerPatternOpacity: 30,
    backgroundEffect: "bokeh", nameEffect: "gradient", nameFont: "rounded", nameColor: "#6d28d9", nameColorEnd: "#db2777", accentColor: "#7c3aed",
  }),
  preset("strawberry-milk", "Strawberry Milk", "Bunny ears and floating hearts", "daylight", "#be185d", {
    primaryColor: "#fbeef0", secondaryColor: "#f3dbe0", cardStyle: "gradient", borderStyle: "dual-tone", avatarShape: "flower",
    avatarDecoration: "bunny-ears", profileEffect: "floating-hearts", bannerMode: "gradient", bannerAnimated: "candy-cloud",
    bannerGradient: { from: "#fda4af", via: "#f9a8d4", to: "#fbcfe8", angle: 135 }, bannerPattern: "polka", bannerPatternOpacity: 26,
    backgroundEffect: "mesh-glow", nameEffect: "gradient", nameFont: "rounded", nameColor: "#be185d", nameColorEnd: "#9f1239", accentColor: "#be185d",
  }),
  preset("matcha-latte", "Matcha Latte", "Soft green tea and mushroom friends", "daylight", "#15803d", {
    primaryColor: "#eaf5ee", secondaryColor: "#dcebe4", cardStyle: "paper", borderStyle: "stitched", avatarShape: "rounded",
    avatarDecoration: "mushroom-friends", profileEffect: "dandelion-seeds", bannerMode: "animated", bannerAnimated: "mint-breeze",
    bannerGradient: { from: "#bbf7d0", via: "#a7f3d0", to: "#d9f99d", angle: 135 }, bannerPattern: "blossoms", bannerPatternOpacity: 28,
    backgroundEffect: "paper-fibre", nameEffect: "solid", nameFont: "serif", nameColor: "#166534", nameColorEnd: "#15803d", accentColor: "#15803d",
  }),
  preset("sky-castle", "Sky Castle", "Cloud cushion over a bright blue day", "daylight", "#1d4ed8", {
    primaryColor: "#eaf3fb", secondaryColor: "#dbe8f5", cardStyle: "frosted", borderStyle: "chrome",
    avatarDecoration: "cloud-puff", profileEffect: "feather-fall", bannerMode: "animated", bannerAnimated: "cloud-kingdom",
    bannerGradient: { from: "#bfdbfe", via: "#e0f2fe", to: "#fbcfe8", angle: 180 }, bannerPattern: "none",
    backgroundEffect: "sunburst", nameEffect: "gradient", nameFont: "display", nameColor: "#1d4ed8", nameColorEnd: "#7c3aed", accentColor: "#1d4ed8",
  }),
  preset("lavender-dream", "Lavender Dream", "Butterflies over purple fields", "daylight", "#6d28d9", {
    primaryColor: "#f1edfb", secondaryColor: "#e2dbf5", cardStyle: "opal", borderStyle: "gradient", avatarShape: "flower",
    avatarDecoration: "butterfly-duet", profileEffect: "butterflies", bannerMode: "animated", bannerAnimated: "lavender-hills",
    bannerGradient: { from: "#ddd6fe", via: "#c4b5fd", to: "#a78bfa", angle: 160 }, bannerPattern: "blossoms", bannerPatternOpacity: 24,
    backgroundEffect: "prism-veil", nameEffect: "gradient", nameFont: "italic", nameColor: "#5b21b6", nameColorEnd: "#a21caf", accentColor: "#6d28d9",
  }),
  preset("lemon-zest", "Lemon Zest", "Sunny candy stars and confetti pop", "daylight", "#a16207", {
    primaryColor: "#fbf8e6", secondaryColor: "#f1ebc8", cardStyle: "gradient", borderStyle: "dual-tone", avatarShape: "octagon",
    avatarDecoration: "candy-stars", profileEffect: "streamers", bannerMode: "gradient", bannerAnimated: "holographic",
    bannerGradient: { from: "#fde68a", via: "#fcd34d", to: "#fdba74", angle: 120 }, bannerPattern: "confetti", bannerPatternOpacity: 30,
    backgroundEffect: "sunburst", nameEffect: "solid", nameFont: "heavy", nameColor: "#a16207", nameColorEnd: "#c2410c", accentColor: "#a16207",
  }),
  preset("sakura-velvet", "Sakura Velvet", "Dusk rose with warm firefly glow", "fantasy", "#f0547b", {
    primaryColor: "#441522", secondaryColor: "#190b10", cardStyle: "velvet", borderStyle: "gradient",
    avatarDecoration: "heart-orbit", profileEffect: "fireflies", bannerMode: "animated", bannerAnimated: "cherry-dusk",
    bannerGradient: { from: "#881337", via: "#9d174d", to: "#190b10", angle: 135 }, bannerPattern: "dots", bannerPatternOpacity: 22,
    backgroundEffect: "grain-silk", nameEffect: "sunset", nameFont: "serif", nameColor: "#fda4af", nameColorEnd: "#fbbf24", accentColor: "#fda4af",
  }),
];

// ─── Allowlist Sets & Sanitization Helpers ───────────────────────────────────

const idSet = <T extends string>(items: readonly { id: T }[]) => new Set<T>(items.map((o) => o.id));

const CARD_STYLE_SET = idSet<ProfileCardStyle>(PROFILE_CARD_STYLE_OPTIONS);
const BORDER_STYLE_SET = idSet<ProfileBorderStyle>(PROFILE_BORDER_STYLE_OPTIONS);
const CARD_RADIUS_SET = idSet<CardRadius>(CARD_RADIUS_OPTIONS);
const AVATAR_SHAPE_SET = idSet<ProfileAvatarShape>(PROFILE_AVATAR_SHAPE_OPTIONS);
const AVATAR_DECORATION_SET = idSet<AvatarDecorationId>(AVATAR_DECORATION_OPTIONS);
const PROFILE_EFFECT_SET = idSet<ProfileEffectId>(PROFILE_EFFECT_OPTIONS);
const EFFECT_DENSITY_SET = idSet<EffectDensity>(EFFECT_DENSITY_OPTIONS);
const MOTION_SPEED_SET = idSet<MotionSpeed>(MOTION_SPEED_OPTIONS);
const BANNER_MODE_SET = idSet<BannerMode>(BANNER_MODE_OPTIONS);
const BANNER_ANIMATED_SET = idSet<BannerAnimatedId>(BANNER_ANIMATED_OPTIONS);
const BANNER_PATTERN_SET = idSet<BannerPatternId>(BANNER_PATTERN_OPTIONS);
const BANNER_POSITION_SET = idSet<BannerPosition>(BANNER_POSITION_OPTIONS);
const BACKGROUND_EFFECT_SET = idSet<BackgroundEffectId>(BACKGROUND_EFFECT_OPTIONS);
const NAME_EFFECT_SET = idSet<NameEffectId>(NAME_EFFECT_OPTIONS);
const NAME_FONT_SET = idSet<NameFontId>(NAME_FONT_OPTIONS);
const PRESET_ID_SET = new Set<ProfilePresetId>(PROFILE_STYLE_PRESETS.map((p) => p.id));
const CUSTOM_TAG_ICON_SET = new Set<CustomTagIconId>(CUSTOM_TAG_ICONS);

const STRICT_HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

function pickEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
  return typeof value === "string" && allowed.has(value as T) ? (value as T) : fallback;
}

function sanitizeStrictHex6(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!STRICT_HEX6_RE.test(trimmed)) return fallback;
  return trimmed.toLowerCase();
}

function sanitizeOptionalStrictHex6(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!STRICT_HEX6_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizePlainText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeProfileStyle(raw: unknown): ProfileStyleConfig {
  const base = DEFAULT_PROFILE_STYLE;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ...base,
      bannerGradient: { ...base.bannerGradient },
      featuredBadges: [...base.featuredBadges],
    };
  }

  const obj = raw as Record<string, unknown>;

  const presetId =
    typeof obj.presetId === "string" && PRESET_ID_SET.has(obj.presetId as ProfilePresetId)
      ? (obj.presetId as ProfilePresetId)
      : null;

  const rawGradient =
    obj.bannerGradient && typeof obj.bannerGradient === "object" && !Array.isArray(obj.bannerGradient)
      ? (obj.bannerGradient as Record<string, unknown>)
      : {};
  const viaHex = sanitizeOptionalStrictHex6(rawGradient.via);

  const rawBgUrl = obj.backgroundImageUrl;
  const backgroundImageUrl =
    typeof rawBgUrl === "string" &&
    rawBgUrl.trim().length > 0 &&
    isClearOrSafeImageAddress(rawBgUrl.trim())
      ? rawBgUrl.trim()
      : null;

  let customTag: ProfileCustomTag | null = null;
  if (obj.customTag && typeof obj.customTag === "object" && !Array.isArray(obj.customTag)) {
    const ct = obj.customTag as Record<string, unknown>;
    const tagText = sanitizePlainText(ct.text, 8);
    if (tagText) {
      customTag = {
        icon: pickEnum(ct.icon, CUSTOM_TAG_ICON_SET, "sparkles"),
        text: tagText,
      };
    }
  }

  const featuredBadges: string[] = [];
  if (Array.isArray(obj.featuredBadges)) {
    const seen = new Set<string>();
    for (const item of obj.featuredBadges) {
      const clean = sanitizePlainText(item, 48);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        featuredBadges.push(clean);
        if (featuredBadges.length >= 6) break;
      }
    }
  }

  return {
    presetId,
    primaryColor: sanitizeStrictHex6(obj.primaryColor, base.primaryColor),
    secondaryColor: sanitizeStrictHex6(obj.secondaryColor, base.secondaryColor),
    accentColor: sanitizeOptionalStrictHex6(obj.accentColor),
    cardStyle: pickEnum(obj.cardStyle, CARD_STYLE_SET, base.cardStyle),
    borderStyle: pickEnum(obj.borderStyle, BORDER_STYLE_SET, base.borderStyle),
    cardRadius: pickEnum(obj.cardRadius, CARD_RADIUS_SET, base.cardRadius),
    surfaceOpacity: clampNumber(obj.surfaceOpacity, 75, 100, base.surfaceOpacity),
    avatarShape: pickEnum(obj.avatarShape, AVATAR_SHAPE_SET, base.avatarShape),
    avatarDecoration: pickEnum(obj.avatarDecoration, AVATAR_DECORATION_SET, base.avatarDecoration),
    profileEffect: pickEnum(obj.profileEffect, PROFILE_EFFECT_SET, base.profileEffect),
    effectDensity: pickEnum(obj.effectDensity, EFFECT_DENSITY_SET, base.effectDensity),
    motionSpeed: pickEnum(obj.motionSpeed, MOTION_SPEED_SET, base.motionSpeed),
    bannerMode: pickEnum(obj.bannerMode, BANNER_MODE_SET, base.bannerMode),
    bannerAnimated: pickEnum(obj.bannerAnimated, BANNER_ANIMATED_SET, base.bannerAnimated),
    bannerGradient: {
      from: sanitizeStrictHex6(rawGradient.from, base.bannerGradient.from),
      ...(viaHex ? { via: viaHex } : {}),
      to: sanitizeStrictHex6(rawGradient.to, base.bannerGradient.to),
      angle: clampNumber(rawGradient.angle, 0, 360, base.bannerGradient.angle),
    },
    bannerPattern: pickEnum(obj.bannerPattern, BANNER_PATTERN_SET, base.bannerPattern),
    bannerPatternOpacity: clampNumber(obj.bannerPatternOpacity, 8, 80, base.bannerPatternOpacity),
    bannerPatternMotion: obj.bannerPatternMotion === true,
    bannerPosition: pickEnum(obj.bannerPosition, BANNER_POSITION_SET, base.bannerPosition),
    backgroundEffect: pickEnum(obj.backgroundEffect, BACKGROUND_EFFECT_SET, base.backgroundEffect),
    backgroundImageUrl,
    backgroundBlur: clampNumber(obj.backgroundBlur, 0, 20, base.backgroundBlur),
    backgroundDim: clampNumber(obj.backgroundDim, 30, 85, base.backgroundDim),
    nameEffect: pickEnum(obj.nameEffect, NAME_EFFECT_SET, base.nameEffect),
    nameFont: pickEnum(obj.nameFont, NAME_FONT_SET, base.nameFont),
    nameColor: sanitizeOptionalStrictHex6(obj.nameColor),
    nameColorEnd: sanitizeOptionalStrictHex6(obj.nameColorEnd),
    pronouns: sanitizePlainText(obj.pronouns, 32),
    customTag,
    statusEmoji: sanitizePlainText(obj.statusEmoji, 8),
    statusText: sanitizePlainText(obj.statusText, 80),
    featuredBadges,
    layoutDensity: obj.layoutDensity === "compact" ? "compact" : "spacious",
  };
}

export function extractProfileStyle(characterConfig: unknown): ProfileStyleConfig {
  if (!characterConfig || typeof characterConfig !== "object" || Array.isArray(characterConfig)) {
    return sanitizeProfileStyle(null);
  }
  const cfg = characterConfig as Record<string, unknown>;
  return sanitizeProfileStyle(cfg.profileStyle);
}

/**
 * Merges a sanitized `ProfileStyleConfig` into `existingConfig` under `.profileStyle`,
 * strictly preserving companion fields (`outfit`, `density`, `displayBorder`, `pixelGap`, etc.).
 */
export function mergeProfileStyleIntoCharacterConfig(
  existingConfig: unknown,
  nextStyle: ProfileStyleConfig | unknown
): Record<string, unknown> {
  const base =
    existingConfig && typeof existingConfig === "object" && !Array.isArray(existingConfig)
      ? { ...(existingConfig as Record<string, unknown>) }
      : {};

  base.profileStyle = sanitizeProfileStyle(nextStyle);
  return base;
}

/**
 * Applies a curated preset while keeping the user's personal identity details
 * (pronouns, guild tag, status and featured badges).
 */
export function applyProfilePreset(
  presetStyle: ProfileStyleConfig,
  current: ProfileStyleConfig
): ProfileStyleConfig {
  return {
    ...presetStyle,
    bannerGradient: { ...presetStyle.bannerGradient },
    pronouns: current.pronouns,
    customTag: current.customTag ? { ...current.customTag } : null,
    statusEmoji: current.statusEmoji,
    statusText: current.statusText,
    featuredBadges: [...current.featuredBadges],
    layoutDensity: current.layoutDensity,
  };
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Builds a coherent random look: palette, accent and motifs chosen to harmonise. */
export function randomizeProfileStyle(current?: ProfileStyleConfig): ProfileStyleConfig {
  const pair = pickRandom(PROFILE_TWO_TONE_PAIRS);
  const isLight = !isDarkColor(pair.primary);
  const accent = pickRandom(isLight ? ACCENT_SWATCHES_LIGHT : ACCENT_SWATCHES_DARK);
  const accentEnd = pickRandom(isLight ? ACCENT_SWATCHES_LIGHT : ACCENT_SWATCHES_DARK);
  const gradientPreset = pickRandom(BANNER_GRADIENT_PRESETS);
  const animatedPool = BANNER_ANIMATED_OPTIONS.filter((o) =>
    isLight ? "light" in o && o.light : !("light" in o && o.light)
  );

  return sanitizeProfileStyle({
    ...(current ?? DEFAULT_PROFILE_STYLE),
    presetId: null,
    primaryColor: pair.primary,
    secondaryColor: pair.secondary,
    accentColor: accent,
    cardStyle: pickRandom(PROFILE_CARD_STYLE_OPTIONS).id,
    borderStyle: pickRandom(PROFILE_BORDER_STYLE_OPTIONS.filter((o) => o.id !== "none")).id,
    cardRadius: pickRandom(CARD_RADIUS_OPTIONS).id,
    avatarShape: pickRandom(PROFILE_AVATAR_SHAPE_OPTIONS).id,
    avatarDecoration: pickRandom(AVATAR_DECORATION_OPTIONS.filter((o) => o.id !== "none")).id,
    profileEffect: pickRandom(PROFILE_EFFECT_OPTIONS.filter((o) => o.id !== "none")).id,
    bannerMode: Math.random() > 0.3 ? "animated" : "gradient",
    bannerAnimated: pickRandom(animatedPool.length ? animatedPool : BANNER_ANIMATED_OPTIONS).id,
    bannerGradient: { ...gradientPreset.gradient },
    bannerPattern: Math.random() > 0.45 ? pickRandom(BANNER_PATTERN_OPTIONS).id : "none",
    bannerPatternOpacity: 14 + Math.floor(Math.random() * 18),
    backgroundEffect: pickRandom(BACKGROUND_EFFECT_OPTIONS).id,
    nameEffect: pickRandom(NAME_EFFECT_OPTIONS).id,
    nameFont: pickRandom(NAME_FONT_OPTIONS).id,
    nameColor: accent,
    nameColorEnd: accentEnd,
  });
}

// ─── WCAG-Safe CSS Variable Compiler (--ps-*) ────────────────────────────────

function solveContrastInk(surfaceHex: string, lightPreferred: string, darkPreferred: string): string {
  const crLight = getContrastRatio(surfaceHex, lightPreferred);
  const crDark = getContrastRatio(surfaceHex, darkPreferred);
  if (crLight >= 4.5 && crDark >= 4.5) {
    return isDarkColor(surfaceHex) ? lightPreferred : darkPreferred;
  }
  if (crLight >= 4.5) return lightPreferred;
  if (crDark >= 4.5) return darkPreferred;
  return getContrastRatio(surfaceHex, "#ffffff") >= getContrastRatio(surfaceHex, "#000000")
    ? "#ffffff"
    : "#000000";
}

/**
 * Picks a readable ink for names and accents: the chosen colour when it
 * already reads at 4.5:1, otherwise the same hue walked lighter or darker
 * until it does. Mid-tone surfaces need this, where no fixed fallback passes.
 */
function solveNameInk(candidateHex: string | null, surfaceHex: string, fallbackInk: string): string {
  const base =
    candidateHex && isValidHex(candidateHex) ? normalizeHex(candidateHex, fallbackInk) : fallbackInk;
  if (getContrastRatio(base, surfaceHex) >= 4.5) return base;
  return getSafeAccentText(base, surfaceHex);
}

const CARD_RADIUS_PX: Record<CardRadius, number> = {
  sharp: 10,
  soft: 16,
  round: 20,
  plush: 30,
};

const MOTION_SPEED_FACTOR: Record<MotionSpeed, number> = {
  calm: 1.6,
  normal: 1,
  lively: 0.62,
};

interface NameFontSpec {
  family: string;
  weight: string;
  tracking: string;
  transform: string;
  fontStyle: string;
  variant: string;
}

const VOICE = "var(--aloft-font-voice, Georgia, 'Times New Roman', serif)";
const INTERFACE = "var(--aloft-font-interface, system-ui, -apple-system, sans-serif)";
const INSTRUMENT = "var(--aloft-font-instrument, ui-monospace, SFMono-Regular, Menlo, monospace)";

const NAME_FONT_SPECS: Record<NameFontId, NameFontSpec> = {
  default: { family: INTERFACE, weight: "700", tracking: "-0.01em", transform: "none", fontStyle: "normal", variant: "normal" },
  serif: { family: VOICE, weight: "700", tracking: "-0.01em", transform: "none", fontStyle: "normal", variant: "normal" },
  italic: { family: VOICE, weight: "500", tracking: "0", transform: "none", fontStyle: "italic", variant: "normal" },
  smallcaps: { family: VOICE, weight: "700", tracking: "0.04em", transform: "none", fontStyle: "normal", variant: "small-caps" },
  display: { family: `var(--aloft-font-voice, ${INTERFACE})`, weight: "800", tracking: "-0.02em", transform: "none", fontStyle: "normal", variant: "normal" },
  heavy: { family: INTERFACE, weight: "900", tracking: "-0.035em", transform: "none", fontStyle: "normal", variant: "normal" },
  wide: { family: INTERFACE, weight: "700", tracking: "0.16em", transform: "uppercase", fontStyle: "normal", variant: "normal" },
  rounded: { family: "'Nunito', 'Quicksand', ui-rounded, 'SF Pro Rounded', system-ui, sans-serif", weight: "800", tracking: "0", transform: "none", fontStyle: "normal", variant: "normal" },
  mono: { family: INSTRUMENT, weight: "600", tracking: "0", transform: "none", fontStyle: "normal", variant: "normal" },
  typewriter: { family: "'Courier Prime', 'Courier New', Courier, ui-monospace, monospace", weight: "700", tracking: "0.02em", transform: "none", fontStyle: "normal", variant: "normal" },
  airy: { family: INTERFACE, weight: "300", tracking: "0.06em", transform: "none", fontStyle: "normal", variant: "normal" },
  poster: { family: INTERFACE, weight: "900", tracking: "-0.01em", transform: "uppercase", fontStyle: "normal", variant: "normal" },
  inscription: { family: VOICE, weight: "600", tracking: "0.14em", transform: "uppercase", fontStyle: "normal", variant: "normal" },
  flourish: { family: VOICE, weight: "800", tracking: "-0.01em", transform: "none", fontStyle: "italic", variant: "normal" },
  couture: { family: "'Didot', 'Bodoni 72', 'Bodoni MT', 'Playfair Display', " + VOICE, weight: "700", tracking: "0.01em", transform: "none", fontStyle: "normal", variant: "normal" },
  terminal: { family: INSTRUMENT, weight: "700", tracking: "0.08em", transform: "uppercase", fontStyle: "normal", variant: "normal" },
  handwritten: { family: "'Bradley Hand', 'Segoe Print', 'Chalkboard SE', 'Comic Neue', cursive", weight: "700", tracking: "0", transform: "none", fontStyle: "normal", variant: "normal" },
  calligraphy: { family: "'Snell Roundhand', 'Apple Chancery', 'Segoe Script', 'Brush Script MT', cursive", weight: "700", tracking: "0", transform: "none", fontStyle: "normal", variant: "normal" },
};

export function bannerGradientCss(gradient: BannerGradientConfig): string {
  return gradient.via
    ? `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.via}, ${gradient.to})`
    : `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})`;
}

export function compileProfileStyleVars(rawStyle: ProfileStyleConfig): Record<string, string> {
  const style = sanitizeProfileStyle(rawStyle);
  const primary = style.primaryColor;
  const secondary = style.secondaryColor;
  const darkSurface = isDarkColor(primary);

  const ink = solveContrastInk(primary, "#f8fafc", "#0f172a");
  const inkSoft = solveContrastInk(primary, "#cbd5e1", "#334155");
  const inkMuted = solveContrastInk(primary, "#94a3b8", "#475569");

  const accentCandidate =
    style.accentColor ?? style.nameColor ?? (darkSurface ? "#a78bfa" : "#6d28d9");
  const accent = solveNameInk(accentCandidate, primary, darkSurface ? "#c4b5fd" : "#5b21b6");
  const accentOn =
    getContrastRatio(accent, "#ffffff") >= 4.5
      ? "#ffffff"
      : getContrastRatio(accent, "#0f172a") >= 4.5
        ? "#0f172a"
        : "#000000";

  const namePrimary = solveNameInk(style.nameColor, primary, ink);
  const nameEnd = solveNameInk(style.nameColorEnd, primary, accent);

  const cardSurfaceBg =
    style.cardStyle === "solid"
      ? primary
      : style.cardStyle === "midnight"
        ? `linear-gradient(175deg, ${primary} 0%, #09080e 100%)`
        : `linear-gradient(165deg, ${primary} 0%, ${secondary} 100%)`;

  const font = NAME_FONT_SPECS[style.nameFont];

  return {
    "--ps-primary": primary,
    "--ps-secondary": secondary,
    "--ps-surface-bg": cardSurfaceBg,
    "--ps-surface-opacity": (style.surfaceOpacity / 100).toFixed(2),
    "--ps-polarity": darkSurface ? "dark" : "light",
    "--ps-ink": ink,
    "--ps-ink-soft": inkSoft,
    "--ps-ink-muted": inkMuted,
    "--ps-line": darkSurface ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.14)",
    "--ps-line-strong": darkSurface ? "rgba(255, 255, 255, 0.24)" : "rgba(15, 23, 42, 0.24)",
    "--ps-pill-bg": darkSurface ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)",
    "--ps-sheen": darkSurface ? "rgba(255, 255, 255, 0.09)" : "rgba(255, 255, 255, 0.55)",
    "--ps-shade": darkSurface ? "rgba(0, 0, 0, 0.45)" : "rgba(15, 23, 42, 0.12)",
    "--ps-accent": accent,
    "--ps-accent-on": accentOn,
    "--ps-banner-gradient": bannerGradientCss(style.bannerGradient),
    "--ps-banner-position": style.bannerPosition,
    "--ps-pattern-opacity": (style.bannerPatternOpacity / 100).toFixed(2),
    "--ps-bg-blur": `${style.backgroundBlur}px`,
    "--ps-bg-dim": (style.backgroundDim / 100).toFixed(2),
    "--ps-radius": `${CARD_RADIUS_PX[style.cardRadius]}px`,
    "--ps-speed": String(MOTION_SPEED_FACTOR[style.motionSpeed]),
    "--ps-name-color": namePrimary,
    "--ps-name-color-end": nameEnd,
    "--ps-name-font": font.family,
    "--ps-name-weight": font.weight,
    "--ps-name-tracking": font.tracking,
    "--ps-name-transform": font.transform,
    "--ps-name-style": font.fontStyle,
    "--ps-name-variant": font.variant,
  };
}
