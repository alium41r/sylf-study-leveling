import { describe, expect, it } from "vitest";
import {
  SYLF_MEMBER_ROLE_ID,
  SYLF_OFFICIAL_CHANNELS,
  SYLF_OFFICIAL_OWNER_USERNAME,
  SYLF_OFFICIAL_ROLES,
  SYLF_OFFICIAL_SERVER_ID,
  SYLF_OWNER_ROLE_ID,
  getOfficialSylfChannel,
  isOfficialSylfInviteInput,
  isOfficialSylfOwnerUsername,
  isOfficialSylfServer,
} from "@/lib/social-rooms/sylf-official-server";
import {
  decodeOfficialMessageContent,
  encodeOfficialMessageContent,
} from "@/lib/social-rooms/server/sylf-official-service";

describe("Official Sylf Community Server contract", () => {
  it("recognizes d4rk (case-insensitive) as the sole Owner username", () => {
    expect(SYLF_OFFICIAL_OWNER_USERNAME).toBe("d4rk");
    expect(isOfficialSylfOwnerUsername("d4rk")).toBe(true);
    expect(isOfficialSylfOwnerUsername("D4RK")).toBe(true);
    expect(isOfficialSylfOwnerUsername("  d4rk  ")).toBe(true);
    expect(isOfficialSylfOwnerUsername("dark")).toBe(false);
    expect(isOfficialSylfOwnerUsername("scholar")).toBe(false);
    expect(isOfficialSylfOwnerUsername(null)).toBe(false);
  });

  it("defines Owner and Member roles and official channels with owner-only announcements", () => {
    expect(isOfficialSylfServer(SYLF_OFFICIAL_SERVER_ID)).toBe(true);
    expect(isOfficialSylfServer("srv-custom")).toBe(false);

    const ownerRole = SYLF_OFFICIAL_ROLES.find((r) => r.id === SYLF_OWNER_ROLE_ID);
    const memberRole = SYLF_OFFICIAL_ROLES.find((r) => r.id === SYLF_MEMBER_ROLE_ID);
    expect(ownerRole?.name).toBe("Owner");
    expect(memberRole?.name).toBe("Member");

    const announcements = getOfficialSylfChannel("sylf-ch-announcements");
    const general = getOfficialSylfChannel("sylf-ch-general");
    expect(announcements?.ownerOnly).toBe(true);
    expect(general?.ownerOnly).toBeFalsy();
    expect(SYLF_OFFICIAL_CHANNELS.some((c) => c.kind === "focus")).toBe(true);
  });

  it("recognizes official Sylf invite codes/links for rejoining", () => {
    expect(isOfficialSylfInviteInput("SYLF")).toBe(true);
    expect(isOfficialSylfInviteInput("sylf")).toBe(true);
    expect(isOfficialSylfInviteInput("https://sylf.app/social?invite=SYLF")).toBe(true);
    expect(isOfficialSylfInviteInput("random-code")).toBe(false);
  });

  it("encodes and decodes replied official server messages losslessly", () => {
    const plain = encodeOfficialMessageContent("  Hello Sylf!  ");
    expect(plain).toBe("Hello Sylf!");
    expect(decodeOfficialMessageContent(plain)).toEqual({ content: "Hello Sylf!" });

    const withReply = encodeOfficialMessageContent("Great point!", "42");
    expect(decodeOfficialMessageContent(withReply)).toEqual({
      replyToId: "42",
      content: "Great point!",
    });
  });
});
