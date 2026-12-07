import { beforeEach, describe, expect, it } from "vitest";
import {
  ALL_PERIMETER_SLOTS,
  ALL_SLOTS,
  DEFAULT_SERVER_DSL_SAMPLE,
  PROFILE_COLOR_PAIRS,
  SOCIAL_ACCENT_SWATCHES,
  SOCIAL_GRADIENTS,
  SOCIAL_THEMES,
  STORY_BACKGROUNDS,
  STORY_TTL_MS,
  addStory,
  appendChannelMessage,
  applyPreset,
  buildServerInviteUrl,
  clampChannelsWidth,
  clearSocialRoomsStorage,
  compileSocialAppearanceVars,
  contrastRatio,
  createDefaultArrangeState,
  createFolder,
  createFreshServer,
  createServerFromDsl,
  decodeServerInvite,
  deleteFolder,
  detectActivePreset,
  encodeServerInvite,
  exportServerToDsl,
  filterActiveStories,
  getHiddenWidgets,
  getWidgetsInSlot,
  isLightHex,
  isSlotAllowedForWidget,
  joinServerByInvite,
  loadAppearanceState,
  loadArrangeState,
  loadFolders,
  loadLocalePrefs,
  loadProfileCardPrefs,
  loadServers,
  loadStories,
  loadVoicePrefs,
  markStoryViewed,
  moveWidgetToSlot,
  parseAppearanceState,
  parseArrangeState,
  parseServerDsl,
  saveAppearanceState,
  saveArrangeState,
  saveLocalePrefs,
  saveProfileCardPrefs,
  saveVoicePrefs,
  setServerNickname,
  slotLabel,
  slotOrientation,
  solveOnAccentColor,
  stepWidgetOrder,
  toggleConversationInFolder,
  togglePanelsJoined,
  toggleServerInFolder,
  toggleWidgetVisible,
  tokenizeServerDsl,
  updateWidgetConfig,
  type GradientId,
  type SocialThemeId,
} from "@/lib/social-rooms";

describe("layout-engine", () => {
  it("provides the exact default Rooms state", () => {
    const def = createDefaultArrangeState();
    expect(def.mode).toBe("rooms");
    expect(def.panels).toBe("apart");
    expect(def.channelsWidth).toBe(248);
    expect(def.widgets.dock).toMatchObject({ visible: true, slot: "bottom-middle" });
    expect(def.widgets.you).toMatchObject({ visible: true, slot: "top-right" });
    expect(def.widgets.channels.visible).toBe(true);
    expect(def.widgets.sidePanel.visible).toBe(false);
    expect(def.widgets.search.visible).toBe(false);
    expect(def.widgets.nowBox.visible).toBe(false);
    expect(detectActivePreset(def)).toBe("dock-below");
  });

  it("supports all 13 slots, orientations, and comma/dot labels", () => {
    expect(ALL_PERIMETER_SLOTS).toHaveLength(12);
    expect(ALL_SLOTS).toHaveLength(13);

    expect(slotOrientation("top-left")).toBe("horizontal");
    expect(slotOrientation("bottom-middle")).toBe("horizontal");
    expect(slotOrientation("channel-bottom")).toBe("horizontal");
    expect(slotOrientation("left-top")).toBe("vertical");
    expect(slotOrientation("right-bottom")).toBe("vertical");

    expect(slotLabel("top-left", "comma")).toBe("Top bar, left");
    expect(slotLabel("top-left", "dot")).toBe("Top bar · left");
    expect(slotLabel("left-middle", "comma")).toBe("Left edge, middle");
    expect(slotLabel("right-top", "dot")).toBe("Right edge · top");
    expect(slotLabel("bottom-right", "comma")).toBe("Bottom bar, right");
    expect(slotLabel("channel-bottom", "comma")).toBe("Bottom of the channel list");
    expect(slotLabel("channel-bottom", "dot")).toBe("Bottom of the channel list");
  });

  it("enforces channel-bottom only for you and nowBox", () => {
    expect(isSlotAllowedForWidget("you", "channel-bottom")).toBe(true);
    expect(isSlotAllowedForWidget("nowBox", "channel-bottom")).toBe(true);
    expect(isSlotAllowedForWidget("dock", "channel-bottom")).toBe(false);
    expect(isSlotAllowedForWidget("channels", "channel-bottom")).toBe(false);
    expect(isSlotAllowedForWidget("sidePanel", "channel-bottom")).toBe(false);
    expect(isSlotAllowedForWidget("search", "channel-bottom")).toBe(false);

    const def = createDefaultArrangeState();
    expect(moveWidgetToSlot(def, "dock", "channel-bottom")).toBe(def);
    const movedYou = moveWidgetToSlot(def, "you", "channel-bottom");
    expect(movedYou.widgets.you.slot).toBe("channel-bottom");
  });

  it("applies and detects all 4 presets cleanly", () => {
    let state = togglePanelsJoined(createDefaultArrangeState(), "joined");

    state = applyPreset(state, "dock-left");
    expect(state.widgets.dock.slot).toBe("left-top");
    expect(state.widgets.you.slot).toBe("top-right");
    expect(state.widgets.channels.visible).toBe(true);
    expect(state.panels).toBe("joined");
    expect(detectActivePreset(state)).toBe("dock-left");

    state = applyPreset(state, "top-bar");
    expect(state.widgets.dock.slot).toBe("top-left");
    expect(state.widgets.you.slot).toBe("top-right");
    expect(state.widgets.channels.visible).toBe(true);
    expect(detectActivePreset(state)).toBe("top-bar");

    state = applyPreset(state, "chat-only");
    expect(state.widgets.dock.slot).toBe("bottom-middle");
    expect(state.widgets.you.slot).toBe("top-right");
    expect(state.widgets.channels.visible).toBe(false);
    expect(detectActivePreset(state)).toBe("chat-only");

    state = applyPreset(state, "dock-below");
    expect(state.widgets.dock.slot).toBe("bottom-middle");
    expect(state.widgets.channels.visible).toBe(true);
    expect(detectActivePreset(state)).toBe("dock-below");
  });

  it("reorders widgets sharing a slot, toggles visibility, and clamps channel width", () => {
    let state = createDefaultArrangeState();
    state = moveWidgetToSlot(state, "dock", "right-top");
    state = moveWidgetToSlot(state, "you", "right-top");
    expect(getWidgetsInSlot(state, "right-top")).toEqual(["dock", "you"]);

    state = stepWidgetOrder(state, "you", -1);
    expect(getWidgetsInSlot(state, "right-top")).toEqual(["you", "dock"]);

    state = toggleWidgetVisible(state, "search", true);
    expect(state.widgets.search.visible).toBe(true);
    expect(getHiddenWidgets(state)).toEqual(["sidePanel", "nowBox"]);

    state = updateWidgetConfig(state, "dock", { show: "hover", size: "compact" });
    expect(state.widgets.dock.show).toBe("hover");
    expect(state.widgets.dock.size).toBe("compact");

    expect(clampChannelsWidth(100)).toBe(200);
    expect(clampChannelsWidth(500)).toBe(360);
    expect(clampChannelsWidth(280.4)).toBe(280);
    expect(clampChannelsWidth(Number.NaN)).toBe(248);
  });

  it("falls back safely on corrupt JSON or invalid widget slots", () => {
    const fromBadJson = parseArrangeState("{broken json");
    expect(fromBadJson).toEqual(createDefaultArrangeState());

    const sanitized = parseArrangeState({
      mode: "invalid",
      panels: "joined",
      channelsWidth: 999,
      widgets: {
        dock: { visible: true, slot: "channel-bottom", order: 5 },
      },
    });
    expect(sanitized.mode).toBe("rooms");
    expect(sanitized.panels).toBe("joined");
    expect(sanitized.channelsWidth).toBe(360);
    expect(sanitized.widgets.dock.slot).toBe("bottom-middle");
  });
});

describe("appearance", () => {
  it("keeps follow-aloft non-invasive unless textScale != 1", () => {
    const def = compileSocialAppearanceVars({
      themeId: "follow-aloft",
      gradientId: null,
      accentHex: "#7F68EC",
      textScale: 1,
    });
    expect(def).toEqual({});

    const scaled = compileSocialAppearanceVars({
      themeId: "follow-aloft",
      gradientId: null,
      accentHex: "#7F68EC",
      textScale: 1.15,
    });
    expect(scaled).toEqual({ "--social-text-scale": "1.15" });

    const customAccentOnly = compileSocialAppearanceVars({
      themeId: "follow-aloft",
      gradientId: null,
      accentHex: "#4DEF77",
      textScale: 1,
    });
    expect(customAccentOnly["--aloft-ground"]).toBeUndefined();
    expect(customAccentOnly["--app-canvas"]).toBeUndefined();
    expect(customAccentOnly["--accent-primary"]).toBe("#4def77");
    expect(customAccentOnly["--aloft-accent"]).toBe("#4def77");
    expect(contrastRatio("#4def77", customAccentOnly["--aloft-accent-on"])).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it("emits matching --aloft-* surface and ink tokens for non-follow-aloft themes", () => {
    const vars = compileSocialAppearanceVars({
      themeId: "ocean",
      gradientId: null,
      accentHex: "#F2CC1F",
      textScale: 1,
    });
    expect(vars["--aloft-ground"]).toBe(vars["--app-canvas"]);
    expect(vars["--aloft-plane"]).toBe(vars["--surface-1"]);
    expect(vars["--aloft-sunken"]).toBe(vars["--surface-2"]);
    expect(vars["--aloft-raised"]).toBe(vars["--surface-raised"]);
    expect(vars["--aloft-ink"]).toBe(vars["--text-primary"]);
    expect(vars["--aloft-ink-soft"]).toBe(vars["--text-secondary"]);
    expect(vars["--aloft-ink-faint"]).toBe(vars["--text-muted"]);
    expect(vars["--aloft-accent"]).toBe(vars["--accent"]);
    expect(vars["--aloft-accent-on"]).toBe(vars["--accent-foreground"]);
    expect(vars["--aloft-accent-ink"]).toBe(vars["--accent-text"]);
  });

  it("guarantees WCAG >= 4.5:1 onAccent across all 14 exact accent swatches", () => {
    expect(SOCIAL_ACCENT_SWATCHES).toHaveLength(14);
    for (const hex of SOCIAL_ACCENT_SWATCHES) {
      const ink = solveOnAccentColor(hex);
      expect(contrastRatio(hex, ink)).toBeGreaterThanOrEqual(4.5);
    }

    // Bright swatches specifically select dark ink
    for (const bright of ["#35E2B5", "#4DEF77", "#9FF635", "#F2CC1F", "#EA9310"]) {
      const ink = solveOnAccentColor(bright);
      expect(isLightHex(ink)).toBe(false);
    }
  });

  it("guarantees >= 4.5:1 contrast across all solid themes, gradients, and custom grounds", () => {
    const solidIds: SocialThemeId[] = [
      "dark",
      "light",
      "match-system",
      "midnight",
      "dim",
      "ocean",
      "forest",
      "rose",
      "paper",
    ];
    expect(Object.keys(SOCIAL_THEMES)).toHaveLength(8);

    for (const themeId of solidIds) {
      for (const systemDark of [true, false]) {
        for (const accentHex of SOCIAL_ACCENT_SWATCHES) {
          const vars = compileSocialAppearanceVars(
            { themeId, gradientId: null, accentHex, textScale: 1 },
            systemDark
          );
          const surface = vars["--surface-1"];
          expect(contrastRatio(vars["--text-primary"], surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(vars["--text-secondary"], surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(vars["--accent-text"], surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(vars["--accent-foreground"], vars["--accent"])).toBeGreaterThanOrEqual(
            4.5
          );
        }
      }
    }

    const gradientIds: GradientId[] = [
      "aurora",
      "sunset",
      "lagoon",
      "grape",
      "ember",
      "mint",
    ];
    expect(Object.keys(SOCIAL_GRADIENTS)).toHaveLength(6);
    for (const gradientId of gradientIds) {
      const vars = compileSocialAppearanceVars({
        themeId: "dark",
        gradientId,
        accentHex: "#4DEF77",
        textScale: 1,
      });
      expect(vars["--social-shell-bg"]).toContain("linear-gradient");
      expect(contrastRatio(vars["--text-primary"], vars["--app-canvas"])).toBeGreaterThanOrEqual(
        4.5
      );
      expect(contrastRatio(vars["--accent-foreground"], vars["--accent"])).toBeGreaterThanOrEqual(
        4.5
      );
    }

    for (const customGround of ["#0A0A0C", "#FFFFFF", "#808080", "#FDE68A", "#1E3A8A"]) {
      const vars = compileSocialAppearanceVars({
        themeId: "custom",
        gradientId: null,
        accentHex: "#F2CC1F",
        textScale: 1,
        customTheme: { ground: customGround },
      });
      const surface = vars["--surface-1"];
      expect(contrastRatio(vars["--text-primary"], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars["--text-secondary"], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars["--accent-text"], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars["--accent-foreground"], vars["--accent"])).toBeGreaterThanOrEqual(
        4.5
      );
    }
  });

  it("exports exact 7 profile colour pairs and 6 story backgrounds and safely parses corrupt data", () => {
    expect(PROFILE_COLOR_PAIRS).toHaveLength(7);
    expect(STORY_BACKGROUNDS).toHaveLength(6);
    expect(parseAppearanceState("not-json").themeId).toBe("follow-aloft");
    expect(
      parseAppearanceState({ themeId: "ocean", accentHex: "bad", textScale: 9 }).textScale
    ).toBe(1.35);
  });
});

describe("server-dsl", () => {
  it("parses DEFAULT_SERVER_DSL_SAMPLE and tokenizes syntax", () => {
    const parsed = parseServerDsl(DEFAULT_SERVER_DSL_SAMPLE);
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.name).toBe("Game night");
    expect(parsed.roles).toEqual([
      { id: "role-host-1", name: "Host", colour: "#F59E0B" },
    ]);
    expect(parsed.categories).toHaveLength(1);
    expect(parsed.categories[0].name).toBe("Chat");
    expect(parsed.categories[0].channels).toEqual([
      { id: "ch-general-1", name: "general", kind: "text" },
      { id: "ch-lfg-2", name: "lfg", kind: "text", icon: "controller" },
    ]);

    const tokens = tokenizeServerDsl(DEFAULT_SERVER_DSL_SAMPLE);
    expect(tokens.some((t) => t.type === "keyword" && t.value === "server")).toBe(true);
    expect(tokens.some((t) => t.type === "property" && t.value === "colour")).toBe(true);
  });

  it("reports line-numbered diagnostics for invalid DSL", () => {
    const missingServer = parseServerDsl("category Chat {\n  text general\n}");
    expect(missingServer.ok).toBe(false);
    expect(missingServer.diagnostics[0].line).toBe(1);

    const unclosedBrace = parseServerDsl("server Study\n  category Chat {\n    text notes");
    expect(unclosedBrace.ok).toBe(false);
    expect(unclosedBrace.diagnostics.some((d) => d.line === 2 && d.severity === "error")).toBe(
      true
    );

    const strayBrace = parseServerDsl("server Study\n}");
    expect(strayBrace.ok).toBe(false);
    expect(strayBrace.diagnostics.some((d) => d.line === 2)).toBe(true);
  });

  it("roundtrips through exportServerToDsl and portable invite links", () => {
    const parsed = parseServerDsl(
      [
        "server Finals Prep { icon: book, accent: #587EEB }",
        "  role Mentor { colour: mint }",
        "  category Focus {",
        '    focus silent-room { icon: timer, topic: "Pomodoro 50/10" }',
        "    voice study-call { private: true }",
        "  }",
      ].join("\n")
    );
    expect(parsed.ok).toBe(true);

    const dsl = exportServerToDsl(parsed);
    const reparsed = parseServerDsl(dsl);
    expect(reparsed.ok).toBe(true);
    expect(reparsed.name).toBe("Finals Prep");
    expect(reparsed.categories[0].channels[0]).toMatchObject({
      name: "silent-room",
      kind: "focus",
      icon: "timer",
      topic: "Pomodoro 50/10",
    });

    const code = encodeServerInvite(parsed);
    const url = buildServerInviteUrl(code);
    expect(url).toContain("https://sylf.app/social?invite=");

    const decodedFromCode = decodeServerInvite(code);
    expect(decodedFromCode.ok).toBe(true);
    const decodedFromUrl = decodeServerInvite(url);
    expect(decodedFromUrl.ok).toBe(true);
    if (decodedFromUrl.ok) {
      expect(decodedFromUrl.server.name).toBe("Finals Prep");
      expect(decodedFromUrl.server.categories[0].channels).toHaveLength(2);
    }

    expect(decodeServerInvite("bad-invite").ok).toBe(false);
  });
});

describe("stores", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists user-scoped layout and appearance safely", () => {
    const user1 = 42;
    const customLayout = applyPreset(createDefaultArrangeState(), "top-bar");
    saveArrangeState(user1, customLayout);
    expect(loadArrangeState(user1).widgets.dock.slot).toBe("top-left");
    expect(loadArrangeState(99).widgets.dock.slot).toBe("bottom-middle");

    saveAppearanceState(user1, {
      themeId: "ocean",
      gradientId: null,
      accentHex: "#35E2B5",
      textScale: 1.1,
    });
    expect(loadAppearanceState(user1).themeId).toBe("ocean");
  });

  it("manages folders and memberships", () => {
    createFolder(7, "Study Squad", { color: "#7F68EC" });
    const folders = loadFolders(7);
    expect(folders).toHaveLength(1);
    const folderId = folders[0].id;

    toggleConversationInFolder(7, folderId, 101);
    toggleServerInFolder(7, folderId, "srv_abc");
    const updated = loadFolders(7);
    expect(updated[0].conversationIds).toEqual([101]);
    expect(updated[0].serverIds).toEqual(["srv_abc"]);

    deleteFolder(7, folderId);
    expect(loadFolders(7)).toEqual([]);
  });

  it("enforces 24h story TTL expiry on filter and load", () => {
    const t0 = 1_700_000_000_000;
    addStory(
      1,
      {
        authorId: 1,
        authorName: "Ada",
        authorUsername: "ada",
        kind: "text",
        textBody: "First",
        backgroundHex: STORY_BACKGROUNDS[0].hex,
        audience: "friends",
      },
      t0
    );

    const activeAtT1 = loadStories(1, t0 + STORY_TTL_MS - 1000);
    expect(activeAtT1).toHaveLength(1);

    markStoryViewed(1, activeAtT1[0].id, t0 + 1000);
    expect(loadStories(1, t0 + 2000)[0].viewedByMe).toBe(true);

    const expired = loadStories(1, t0 + STORY_TTL_MS + 1);
    expect(expired).toEqual([]);
    expect(
      filterActiveStories(
        [
          {
            id: "s1",
            authorId: 1,
            authorName: "A",
            authorUsername: "a",
            kind: "text",
            audience: "friends",
            createdAt: t0,
            expiresAt: t0 + STORY_TTL_MS,
          },
        ],
        t0 + STORY_TTL_MS
      )
    ).toEqual([]);
  });

  it("creates fresh servers, DSL servers, invite joins, messages, nicknames, and clears storage", () => {
    const fresh = createFreshServer(1, "CS 101");
    expect(fresh.categories[0].channels.map((c) => [c.name, c.kind])).toEqual([
      ["general", "text"],
      ["Study lounge", "focus"],
    ]);

    const fromDsl = createServerFromDsl(1, DEFAULT_SERVER_DSL_SAMPLE);
    expect(fromDsl.ok).toBe(true);

    const joined = joinServerByInvite(2, buildServerInviteUrl(fresh.inviteCode));
    expect(joined.ok).toBe(true);
    if (joined.ok) {
      expect(joined.alreadyJoined).toBe(false);
      const dup = joinServerByInvite(2, fresh.inviteCode);
      expect(dup.ok && dup.alreadyJoined).toBe(true);

      const channelId = joined.server.categories[0].channels[0].id;
      appendChannelMessage(2, joined.server.id, channelId, {
        authorId: 2,
        authorName: "Bob",
        authorUsername: "bob",
        content: "hello room",
      });
      setServerNickname(2, joined.server.id, 2, "Bobby");
      const saved = loadServers(2);
      expect(saved[0].messages[channelId]).toHaveLength(1);
      expect(saved[0].nicknames[2]).toBe("Bobby");
    }

    saveProfileCardPrefs(2, {
      topColor: "#7C3AED",
      bottomColor: "#DB2777",
      status: "studying",
      customStatusText: "Deep work",
      clearAfter: "30m",
      statusExpiresAt: 1000,
    });
    expect(loadProfileCardPrefs(2, 500).customStatusText).toBe("Deep work");
    expect(loadProfileCardPrefs(2, 1500).customStatusText).toBe("");

    saveVoicePrefs(2, { ...loadVoicePrefs(2), muted: true, inputVolume: 150 });
    expect(loadVoicePrefs(2).muted).toBe(true);
    expect(loadVoicePrefs(2).inputVolume).toBe(100);

    saveLocalePrefs(2, { language: "ja", timeFormat: "24h", compactTimestamps: true });
    expect(loadLocalePrefs(2)).toEqual({
      language: "ja",
      timeFormat: "24h",
      compactTimestamps: true,
    });

    clearSocialRoomsStorage(2);
    expect(loadServers(2)).toEqual([]);
    expect(loadLocalePrefs(2).timeFormat).toBe("12h");
  });
});
