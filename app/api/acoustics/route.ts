import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CURATED_SOUNDSCAPES = [
  // ─── NATURE & WEATHER ─────────────────────────────────────
  {
    id: 1,
    title: "Forest Wind & Leaves",
    category: "NATURE",
    frequency: "Organic Wind",
    audioUrl: "/audio/ambient/wind.ogg",
    duration: 60,
    defaultVolume: 0.65,
    description: "Gentle woodland breeze rustling through high canopies and forest foliage.",
    tags: ["Forest", "Wind", "Nature", "Calm"],
    isPreset: true,
    orderIndex: 0,
  },
  {
    id: 2,
    title: "Ocean Waves & Surf",
    category: "NATURE",
    frequency: "0.1Hz Swell",
    audioUrl: "/audio/ambient/waves.ogg",
    duration: 60,
    defaultVolume: 0.75,
    description: "Deep oceanic swells and gentle foaming surf rolling rhythmically onto shore.",
    tags: ["Ocean", "Waves", "Nature", "Rhythm"],
    isPreset: true,
    orderIndex: 1,
  },
  {
    id: 3,
    title: "Running Mountain Stream",
    category: "NATURE",
    frequency: "Flowing Water",
    audioUrl: "/audio/ambient/stream.ogg",
    duration: 60,
    defaultVolume: 0.7,
    description: "Gentle bubbling mountain stream with natural water resonance.",
    tags: ["Stream", "Water", "Nature", "Fresh"],
    isPreset: true,
    orderIndex: 2,
  },
  {
    id: 4,
    title: "Summer Night Crickets",
    category: "NATURE",
    frequency: "Nocturnal Field",
    audioUrl: "/audio/ambient/summer-night.ogg",
    duration: 60,
    defaultVolume: 0.65,
    description: "Calm evening breeze and distant meadow crickets for quiet nocturnal study.",
    tags: ["Night", "Summer", "Nature", "Focus"],
    isPreset: true,
    orderIndex: 3,
  },
  {
    id: 5,
    title: "Night Campfire Glow",
    category: "NATURE",
    frequency: "Thermal Glow",
    audioUrl: "/audio/ambient/fireplace.ogg",
    duration: 60,
    defaultVolume: 0.7,
    description: "Subtle ember crackles and warm low flame hum for quiet study sessions.",
    tags: ["Campfire", "Night", "Warmth", "Cabin"],
    isPreset: true,
    orderIndex: 4,
  },
  {
    id: 6,
    title: "Forest Birds & Foliage",
    category: "NATURE",
    frequency: "Woodland Canopy",
    audioUrl: "/audio/ambient/birds.ogg",
    duration: 60,
    defaultVolume: 0.65,
    description: "Gentle woodland canopy atmosphere with distant birdsong.",
    tags: ["Birds", "Forest", "Morning", "Nature"],
    isPreset: true,
    orderIndex: 5,
  },

  // ─── AMBIENT & WORKSPACE ───────────────────────────────────
  {
    id: 7,
    title: "Gentle Rain on Window",
    category: "AMBIENT",
    frequency: "Precipitation Field",
    audioUrl: "/audio/ambient/rain.ogg",
    duration: 60,
    defaultVolume: 0.75,
    description: "Soothing rhythmic rainfall and gentle droplet patter on glass.",
    tags: ["Rain", "Atmosphere", "Calm", "Cozy"],
    isPreset: true,
    orderIndex: 6,
  },
  {
    id: 8,
    title: "Distant Thunder & Storm",
    category: "AMBIENT",
    frequency: "Storm Atmosphere",
    audioUrl: "/audio/ambient/storm.ogg",
    duration: 60,
    defaultVolume: 0.75,
    description: "Gentle precipitation accompanied by rolling distant thunder claps.",
    tags: ["Storm", "Thunder", "Atmosphere"],
    isPreset: true,
    orderIndex: 7,
  },
  {
    id: 9,
    title: "Quiet Cafe Murmur",
    category: "AMBIENT",
    frequency: "Warm Room Tone",
    audioUrl: "/audio/ambient/coffee-shop.ogg",
    duration: 60,
    defaultVolume: 0.7,
    description: "Subtle cafe murmur, soft ceramic clinks, and warm coffeehouse atmosphere.",
    tags: ["Cafe", "Workspace", "Study", "Murmur"],
    isPreset: true,
    orderIndex: 8,
  },
  {
    id: 10,
    title: "Mechanical Typing Room",
    category: "AMBIENT",
    frequency: "Acoustic Keystrokes",
    audioUrl: "/audio/ambient/keyboard.wav",
    duration: 60,
    defaultVolume: 0.6,
    description: "Rhythmic tactile mechanical keystroke ambiance for high-velocity coding.",
    tags: ["Keyboard", "Typing", "Coding", "Workspace"],
    isPreset: true,
    orderIndex: 9,
  },
  {
    id: 11,
    title: "City Rain & Ambience",
    category: "AMBIENT",
    frequency: "Urban Rain Field",
    audioUrl: "/audio/ambient/city.ogg",
    duration: 60,
    defaultVolume: 0.65,
    description: "Distant urban rain atmosphere and gentle city background tones.",
    tags: ["City", "Rain", "Urban", "Focus"],
    isPreset: true,
    orderIndex: 10,
  },

  // ─── PURE FOCUS NOISE ──────────────────────────────────────
  {
    id: 12,
    title: "Studio White Noise",
    category: "NOISE",
    frequency: "Broadband Spectrum",
    audioUrl: "/audio/ambient/white-noise.ogg",
    duration: 60,
    defaultVolume: 0.65,
    description: "Even broadband acoustic masking for high-noise study environments.",
    tags: ["White Noise", "Masking", "Isolation"],
    isPreset: true,
    orderIndex: 11,
  },
  {
    id: 13,
    title: "Pure Pink Noise",
    category: "NOISE",
    frequency: "1/f Equal-Energy",
    audioUrl: "/audio/ambient/pink-noise.ogg",
    duration: 60,
    defaultVolume: 0.7,
    description: "Mellow balanced noise aiding memory retention and deep concentration.",
    tags: ["Pink Noise", "Focus", "Memory"],
    isPreset: true,
    orderIndex: 12,
  },
  {
    id: 14,
    title: "Obsidian Brown Noise",
    category: "NOISE",
    frequency: "Sub-bass Brownian",
    audioUrl: "/audio/soundscapes/deep-brown-noise.wav",
    duration: 60,
    defaultVolume: 0.8,
    description: "Deep waterfall rumble filtered for zero ear fatigue and complete distraction masking.",
    tags: ["Brown Noise", "Masking", "Deep Focus"],
    isPreset: true,
    orderIndex: 13,
  },
];

import { getCachedAcousticTracks } from "@/lib/cache-service";

const ACOUSTICS_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
} as const;

export async function GET() {
  try {
    const tracks = await getCachedAcousticTracks();

    if (!tracks || tracks.length === 0) {
      return NextResponse.json({ tracks: CURATED_SOUNDSCAPES }, { headers: ACOUSTICS_CACHE_HEADERS });
    }

    return NextResponse.json({ tracks }, { headers: ACOUSTICS_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ tracks: CURATED_SOUNDSCAPES }, { headers: ACOUSTICS_CACHE_HEADERS });
  }
}
