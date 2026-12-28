"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  FlaskConical,
  Gem,
  Headphones,
  ImageIcon,
  Layers,
  Package,
  Plus,
  Search,
  Shield,
  Sparkles,
  Sword,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { SylphIcon } from "@/app/components/icons";
import { useAuth } from "@/app/components/AuthProvider";
import { CustomAudioContext } from "@/app/components/CustomAudioContext";
import { COSMETICS_CATALOG } from "@/lib/cosmetics-catalog";
import {
  characterStyles,
  ownedInventory,
  storedProfileCosmetics,
  type CollectionItem,
  type CollectionCosmetic,
} from "@/lib/system-collection";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { WORLD_ENABLED, hidesWorldLink } from "@/lib/sylf-world";
import Link from "next/link";
import { Button, IconButton } from "@/app/components/aloft/ui";
import { HubCard, HubChip, HubEmpty, HubLink, HubPage, HubSheet, HubState, Ring } from "../../components/hub";
import { Art, CollectionSkeleton, TileButton, TileGrid, rarityLabel, rarityOf, type Tile } from "./collectionTiles";
import styles from "./collection.module.css";

type Section = "items" | "character" | "backgrounds" | "audio" | "profile" | "economy";
interface Background {
  id: number;
  name: string;
  signedUrl?: string | null;
  publicUrl?: string;
}
interface Economy {
  currentBalance: number;
  totalEarned: number;
  totalSpent: number;
  totalHpLost: number;
  currentHp: number;
  maxHp: number;
}
interface Data {
  inventory: { inventory: CollectionItem[] } | null;
  cosmetics: { cosmetics: CollectionCosmetic[]; active: Record<string, string> } | null;
  backgrounds: { backgrounds: Background[]; quota: { used: number; max: number } } | null;
  catalog: { categories: { name: string; backgrounds: Background[] }[] } | null;
  economy: Economy | null;
}
const EMPTY: Data = { inventory: null, cosmetics: null, backgrounds: null, catalog: null, economy: null };
const SECTIONS = [
  { id: "items", title: "Items", icon: Package, href: "/locker?tab=items", action: "Locker" },
  { id: "character", title: "Styles", icon: Sparkles, href: "/locker?tab=identity&view=customizer", action: "Customizer" },
  { id: "backgrounds", title: "Backdrops", icon: ImageIcon, href: "/settings/focus-backgrounds", action: "Gallery" },
  { id: "audio", title: "Audio", icon: Headphones, href: "/locker?tab=acoustics", action: "Acoustics" },
  { id: "profile", title: "Keepsakes", icon: UserRound, href: "/locker?tab=identity", action: "Studio" },
  { id: "economy", title: "Sylph", icon: SylphIcon, href: "/settings/stats", action: "Stats" },
] as const;

/**
 * Items come from the Shop and the companion from the Locker's studio: both are Sylf World. While World is switched off
 * (lib/sylf-world.ts) their sections, counts and the links into the Locker are hidden; the rest of the collection stays.
 */
const WORLD_SECTIONS: readonly Section[] = ["items", "character"];
const visibleSections = (world: boolean) => SECTIONS.filter((item) => world || !WORLD_SECTIONS.includes(item.id));

const FILTERS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "All", label: "All", icon: Layers },
  { id: "Equipped", label: "Equipped", icon: Check },
  { id: "Consumables", label: "Consumables", icon: FlaskConical },
];
const SLOT_ICONS: Record<string, LucideIcon> = { WEAPON: Sword, ARMOR: Shield, ACCESSORY: Gem };
const KEEPSAKE_KEYS = { FRAME: "activeFrame", TITLE: "activeTitle", NAME_COLOR: "activeNameColor" } as const;
const titleCase = (value: string) => value.replace(/_/g, " ").toLowerCase().replace(/^\w/, (char) => char.toUpperCase());
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function CollectionSettingsScreen() {
  const { user } = useAuth();
  return <CollectionContent key={user?.id || "guest"} />;
}

function CollectionContent() {
  const { user } = useAuth();
  const audio = useContext(CustomAudioContext);
  const world = WORLD_ENABLED;
  const sections = visibleSections(world);
  const [section, setSection] = useState<Section>(sections[0].id);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [itemFilter, setItemFilter] = useState("All");
  const [open, setOpen] = useState<Tile | null>(null);
  const [data, setData] = useState<Data>(EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const userId = user?.id;
  const isCollectionLoading = !user || loading;
  const deferred = useDeferredLoading(isCollectionLoading, {
    stickyReady: true,
    resetKey: `${userId ?? "guest"}:${revision}`,
  });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const sources = [
      ["inventory", "/api/inventory", "items"],
      ["cosmetics", "/api/cosmetics", "profile keepsakes"],
      ["backgrounds", "/api/user/focus-backgrounds", "personal backgrounds"],
      ["catalog", "/api/focus-backgrounds", "official backgrounds"],
      ["economy", "/api/currency/stats", "currency ledger"],
    ] as const;
    void Promise.all(
      sources.map(async ([key, url, label]) => {
        try {
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw new Error(label);
          const payload = await response.json();
          if (!cancelled) setData((previous) => ({ ...previous, [key]: payload }));
        } catch {
          if (!cancelled) setErrors((previous) => [...previous, label]);
        }
      })
    ).then(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, revision]);

  const retry = () => {
    setLoading(true);
    setErrors([]);
    setData(EMPTY);
    setRevision((value) => value + 1);
  };

  const inventory = useMemo(() => ownedInventory(data.inventory?.inventory || []), [data.inventory]);
  const profileCosmetics = useMemo(() => storedProfileCosmetics(data.cosmetics?.cosmetics || []), [data.cosmetics]);
  const visualStyles = useMemo(
    () => characterStyles(user?.level || 1, user?.hunterRank || "E", user?.characterConfig),
    [user?.level, user?.hunterRank, user?.characterConfig]
  );
  const personalBackgrounds = data.backgrounds?.backgrounds || [];
  const officialBackgrounds = (data.catalog?.categories || []).flatMap((category) => category.backgrounds || []);
  const tracks = audio?.library || [];
  const current = sections.find((item) => item.id === section) ?? sections[0];
  const search = query.trim().toLowerCase();
  const matches = (...values: (string | undefined)[]) => !search || values.some((value) => value?.toLowerCase().includes(search));
  const linkFor = (target: Section): Tile["link"] => {
    const entry = SECTIONS.find((item) => item.id === target);
    return entry && !hidesWorldLink(entry.href, world) ? { href: entry.href, label: entry.action } : undefined;
  };

  // ─── Tile builders (all from data this page already loads) ───
  const itemTile = (entry: CollectionItem): Tile => ({
    key: `item:${entry.id}`,
    name: entry.item.name,
    art: { kind: "icon", icon: entry.item.category === "CONSUMABLE" ? FlaskConical : (SLOT_ICONS[entry.item.slot] ?? Package) },
    rarity: entry.item.rarity,
    active: entry.isEquipped,
    quantity: entry.quantity,
    chips: [entry.item.slot === "NONE" ? titleCase(entry.item.category) : titleCase(entry.item.slot)],
    detail: entry.item.description,
    link: linkFor("items"),
  });
  const styleTile = (style: (typeof visualStyles)[number]): Tile => ({
    key: `style:${style.id}`,
    name: style.label,
    art: style.imagePath ? { kind: "image", src: style.imagePath } : { kind: "icon", icon: Sparkles },
    rarity: style.rarity,
    active: style.active,
    locked: !style.available,
    chips: [style.kind, ...(style.available ? [] : [`Lv ${style.requiredLevel || 1}`, style.requiredRank || "RANK E"])],
    detail: style.description,
    link: linkFor("character"),
  });
  const backgroundTile = (background: Background, personal: boolean): Tile => {
    const image = background.signedUrl || background.publicUrl;
    const rawName = (background.name || "").trim();
    const displayName =
      rawName && rawName === rawName.toLowerCase()
        ? rawName.charAt(0).toUpperCase() + rawName.slice(1)
        : rawName || "Untitled";
    return {
      key: `${personal ? "mine" : "official"}:${background.id}`,
      name: displayName,
      art: image ? { kind: "image", src: image } : { kind: "icon", icon: ImageIcon },
      chips: [personal ? "Personal" : "Shared"],
      wide: true,
      link: linkFor("backgrounds"),
    };
  };
  const trackTile = (track: (typeof tracks)[number]): Tile => ({
    key: `track:${track.id}`,
    name: track.title,
    art: { kind: "wave", seed: track.id },
    active: track.id === audio?.activeTrackId,
    chips: [`${(track.sizeBytes / 1024 / 1024).toFixed(1)} MB`, clock(track.duration)],
    detail: track.originalFilename,
    link: linkFor("audio"),
  });
  const keepsakeTiles: Tile[] = profileCosmetics.map((cosmetic) => {
    const category = cosmetic.category as keyof typeof KEEPSAKE_KEYS;
    const definition = COSMETICS_CATALOG[category].find((entry) => entry.id === cosmetic.itemKey);
    const name = definition?.name || titleCase(cosmetic.itemKey);
    const art: Tile["art"] =
      category === "FRAME" && definition
        ? { kind: "frame", className: definition.value }
        : category === "TITLE"
          ? { kind: "text", text: definition?.value || name }
          : { kind: "text", text: "Aa", className: definition?.value };
    return {
      key: `keepsake:${cosmetic.category}:${cosmetic.itemKey}`,
      name,
      art,
      rarity: definition?.rarity,
      active: data.cosmetics?.active[KEEPSAKE_KEYS[category]] === cosmetic.itemKey,
      chips: [titleCase(cosmetic.category)],
      detail: definition?.description,
      link: linkFor("profile"),
    };
  });
  const profileTiles: Tile[] = user
    ? [
        {
          key: "profile:avatar",
          name: "Picture",
          art: user.avatarUrl ? { kind: "image", src: user.avatarUrl } : { kind: "icon", icon: UserRound },
          chips: [user.avatarUrl ? "Custom" : "Default"],
          link: linkFor("profile"),
        },
        {
          key: "profile:banner",
          name: "Banner",
          art: user.bannerUrl ? { kind: "image", src: user.bannerUrl } : { kind: "icon", icon: ImageIcon },
          chips: [user.bannerUrl ? "Custom" : "Default"],
          link: linkFor("profile"),
        },
        {
          key: "profile:bio",
          name: "Bio",
          art: { kind: "icon", icon: UserRound },
          chips: [user.bio ? "Saved" : "Empty"],
          detail: user.bio || undefined,
          link: linkFor("profile"),
        },
      ]
    : [];

  const itemTiles = inventory
    .filter(
      (entry) =>
        matches(entry.item.name, entry.item.description, entry.item.sku) &&
        (itemFilter === "All" || (itemFilter === "Equipped" ? entry.isEquipped : entry.item.category === "CONSUMABLE"))
    )
    .map(itemTile);
  const styleTiles = visualStyles.filter((style) => matches(style.label, style.kind, style.description)).map(styleTile);
  const personalTiles = personalBackgrounds.filter((background) => matches(background.name)).map((background) => backgroundTile(background, true));
  const officialTiles = officialBackgrounds.filter((background) => matches(background.name)).map((background) => backgroundTile(background, false));
  const trackTiles = tracks.filter((track) => matches(track.title, track.originalFilename)).map(trackTile);

  // The "what you wear" hero: only things that are actually equipped/active, plus the next locked styles the page already knows.
  const showcase: Tile[] = [
    ...(world ? inventory.filter((entry) => entry.isEquipped).map(itemTile) : []),
    ...keepsakeTiles.filter((tile) => tile.active),
    ...(world ? visualStyles.filter((style) => style.active && style.available).map(styleTile) : []),
    ...trackTiles.filter((tile) => tile.active),
    ...(world
      ? visualStyles
          .filter((style) => !style.available)
          .sort((a, b) => (a.requiredLevel || 1) - (b.requiredLevel || 1))
          .slice(0, 2)
          .map(styleTile)
      : []),
  ];

  const stylesAvailable = visualStyles.filter((style) => style.available).length;
  const counts: Record<Section, number | null> = {
    items: data.inventory ? inventory.length : null,
    character: stylesAvailable,
    backgrounds: data.backgrounds ? personalBackgrounds.length : null,
    audio: audio ? tracks.length : null,
    profile: data.cosmetics ? profileCosmetics.length : null,
    economy: data.economy?.currentBalance ?? null,
  };
  const rings: Partial<Record<Section, { value: number; max: number }>> = {
    character: { value: stylesAvailable, max: visualStyles.length },
    ...(data.backgrounds ? { backgrounds: { value: data.backgrounds.quota.used, max: data.backgrounds.quota.max } } : {}),
  };

  const openSection = (id: Section) => {
    setSection(id);
    setQuery("");
    setSearchOpen(false);
    setItemFilter("All");
  };
  const allFailed = !loading && errors.length >= 5;
  const searchable = section !== "economy" && section !== "profile";
  const emptyFiltered = Boolean(search) || itemFilter !== "All";

  const audioLink = linkFor("audio");
  const canUpload = Boolean(data.backgrounds && !search && data.backgrounds.quota.used < data.backgrounds.quota.max);
  const uploadTile = (
    <Link className={styles.addTile} href="/settings/focus-backgrounds" aria-label="Upload">
      <Plus size={24} aria-hidden="true" />
      <span>Upload</span>
    </Link>
  );
  const currentLink = linkFor(current.id);
  const gallery = (() => {
    if (section === "items") {
      if (!data.inventory) return <HubEmpty icon={<Package size={28} />} title="Items unavailable" />;
      return itemTiles.length ? (
        <TileGrid tiles={itemTiles} onOpen={setOpen} />
      ) : (
        <HubEmpty icon={<Package size={28} />} title={emptyFiltered ? "No matches" : "No items yet"} />
      );
    }
    if (section === "character")
      return styleTiles.length ? <TileGrid tiles={styleTiles} onOpen={setOpen} /> : <HubEmpty icon={<Sparkles size={28} />} title="No matches" />;
    if (section === "backgrounds")
      return (
        <>
          <div className={styles.groupHead}>
            <ImageIcon size={16} aria-hidden="true" />
            <span>Yours</span>
            {data.backgrounds && (
              <strong>
                {data.backgrounds.quota.used} / {data.backgrounds.quota.max}
              </strong>
            )}
          </div>
          {personalTiles.length || canUpload ? (
            <TileGrid tiles={personalTiles} onOpen={setOpen} wide after={canUpload ? uploadTile : undefined} />
          ) : (
            <HubEmpty
              icon={<ImageIcon size={28} />}
              title={search ? "No matches" : data.backgrounds ? "No images yet" : "Images unavailable"}
              action={!search && data.backgrounds ? <HubLink href="/settings/focus-backgrounds">Upload</HubLink> : undefined}
            />
          )}
          <div className={styles.groupHead}>
            <Sparkles size={16} aria-hidden="true" />
            <span>Official</span>
            {data.catalog && <strong>{officialBackgrounds.length}</strong>}
          </div>
          {officialTiles.length ? (
            <TileGrid tiles={officialTiles} onOpen={setOpen} wide />
          ) : (
            <HubEmpty icon={<Sparkles size={28} />} title={search ? "No matches" : data.catalog ? "None yet" : "Unavailable"} />
          )}
        </>
      );
    if (section === "audio")
      return (
        <>
          {audio?.error && (
            <div className={styles.alert} role="alert">
              <span>{audio.error}</span>
            </div>
          )}
          {trackTiles.length ? (
            <TileGrid tiles={trackTiles} onOpen={setOpen} />
          ) : (
            <HubEmpty
              icon={<Headphones size={28} />}
              title={search ? "No matches" : "No tracks yet"}
              action={audioLink ? <HubLink href={audioLink.href}>Import</HubLink> : undefined}
            />
          )}
        </>
      );
    if (section === "profile")
      return (
        <>
          <TileGrid tiles={profileTiles} onOpen={setOpen} />
          {keepsakeTiles.length ? (
            <TileGrid tiles={keepsakeTiles} onOpen={setOpen} />
          ) : (
            <HubEmpty icon={<Layers size={28} />} title={data.cosmetics ? "No keepsakes yet" : "Keepsakes unavailable"} />
          )}
          <HubLink href="/settings/appearance">Appearance</HubLink>
        </>
      );
    if (!data.economy) return <HubEmpty icon={<SylphIcon size={28} />} title="Ledger unavailable" />;
    return (
      <div className={styles.ledger}>
        {(
          [
            ["Balance", data.economy.currentBalance],
            ["Earned", data.economy.totalEarned],
            ["Spent", data.economy.totalSpent],
            ["HP lost", data.economy.totalHpLost],
          ] as const
        ).map(([name, value]) => (
          <div className={styles.stat} key={name}>
            <SylphIcon size={20} aria-hidden="true" />
            <span className={styles.statValue}>{value.toLocaleString()}</span>
            <span className={styles.statLabel}>{name}</span>
          </div>
        ))}
      </div>
    );
  })();

  return (
    <HubPage title="Collection">
      {allFailed ? (
        <HubState title="Couldn't load" onRetry={retry} />
      ) : (
        errors.length > 0 && (
          <div className={styles.alert} role="alert">
            <span>Some items didn&apos;t load</span>
            <Button className={styles.retry} onClick={retry}>
              Retry
            </Button>
          </div>
        )
      )}
      {allFailed ? null : !deferred.showContent || !user ? (
        deferred.showSkeleton ? (
          <CollectionSkeleton slow={deferred.slow} onRetry={retry} />
        ) : (
          <div className="min-h-[360px]" aria-busy="true" />
        )
      ) : (
        <>
          {showcase.length > 0 && (
            <HubCard tone="accent" span={4} label="Equipped">
              <div className={styles.showcase}>
                {showcase.map((tile) => (
                  <TileButton key={`show:${tile.key}`} tile={tile} onOpen={setOpen} mini />
                ))}
              </div>
            </HubCard>
          )}
          <nav className={styles.shelf} aria-label="Collection">
            {sections.map(({ id, title, icon: Icon }) => {
              const ring = rings[id];
              const count = counts[id];
              const icon = <Icon size={20} aria-hidden="true" />;
              return (
                <button
                  key={id}
                  type="button"
                  className={styles.cat}
                  aria-pressed={section === id}
                  aria-label={`${title}${count === null ? "" : ` ${count}${ring ? ` of ${ring.max}` : ""}`}`}
                  onClick={() => openSection(id)}
                >
                  {ring ? (
                    <Ring value={ring.value} max={ring.max} size={44} stroke={8} label={`${title} ${ring.value} of ${ring.max}`}>
                      {icon}
                    </Ring>
                  ) : (
                    <span className={styles.catIcon}>{icon}</span>
                  )}
                  <span className={styles.catName}>{title}</span>
                  <span className={styles.catCount}>{count === null ? "\u00a0" : count.toLocaleString()}</span>
                </button>
              );
            })}
          </nav>
          <div className={styles.toolbar}>
            {searchable &&
              (searchOpen ? (
                <label className={styles.searchField}>
                  <Search size={18} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search collection"
                    value={query}
                    autoFocus
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <IconButton
                    className={styles.tool}
                    label="Close search"
                    icon={<X size={18} aria-hidden="true" />}
                    onClick={() => {
                      setQuery("");
                      setSearchOpen(false);
                    }}
                  />
                </label>
              ) : (
                <IconButton
                  className={styles.tool}
                  label="Search collection"
                  icon={<Search size={18} aria-hidden="true" />}
                  onClick={() => setSearchOpen(true)}
                />
              ))}
            {section === "items" && !searchOpen && (
              <div className={styles.chips} role="group" aria-label="Item filters">
                {FILTERS.map(({ id, label, icon: Icon }) => (
                  <IconButton
                    key={id}
                    className={styles.chipBtn}
                    aria-pressed={itemFilter === id}
                    label={label}
                    icon={<Icon size={18} aria-hidden="true" />}
                    onClick={() => setItemFilter(id)}
                  />
                ))}
              </div>
            )}
            {!searchOpen && <span className={styles.spacer} />}
            {!searchOpen && currentLink && (
              <span className={styles.open}>
                <HubLink href={currentLink.href}>
                  {current.action}
                  <ArrowUpRight size={14} aria-hidden="true" />
                </HubLink>
              </span>
            )}
          </div>
          <section aria-label={current.title} aria-busy={loading} style={{ display: "contents" }}>
            {gallery}
          </section>
        </>
      )}
      <HubSheet open={open !== null} onClose={() => setOpen(null)} title={open?.name ?? ""}>
        {open && (
          <>
            <div className={styles.sheetArt} data-rarity={open.rarity ? rarityOf(open.rarity) : undefined} data-wide={open.wide ? "" : undefined}>
              <Art art={open.art} name={open.name} />
            </div>
            <div className={styles.sheetChips}>
              {open.rarity && <HubChip>{rarityLabel(open.rarity)}</HubChip>}
              {open.chips.map((chip) => (
                <HubChip key={chip}>{chip}</HubChip>
              ))}
              {open.quantity !== undefined && open.quantity > 1 && <HubChip>×{open.quantity}</HubChip>}
              {open.active && <HubChip icon={<Check size={14} />}>Equipped</HubChip>}
              {open.locked && <HubChip>Locked</HubChip>}
            </div>
            {open.detail && <p className={styles.detail}>{open.detail}</p>}
            {open.link && (
              <div className={styles.sheetLink}>
                <HubLink href={open.link.href}>
                  {open.link.label}
                  <ArrowUpRight size={14} aria-hidden="true" />
                </HubLink>
              </div>
            )}
          </>
        )}
      </HubSheet>
    </HubPage>
  );
}
export default CollectionSettingsScreen;
