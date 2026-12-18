import { describe, expect, it } from "vitest";
import { parseSystemMessage } from "@/app/social/components/MessageItem";

describe("parseSystemMessage", () => {
  it("strips the tag and markdown from group system lines", () => {
    expect(parseSystemMessage('[GROUP_ADDED] **Ali** added you to the group **"Study"**.')).toBe(
      'Ali added you to the group "Study".'
    );
  });

  it("ignores ordinary messages", () => {
    expect(parseSystemMessage("hello [GROUP_ADDED]")).toBeNull();
    expect(parseSystemMessage("plain")).toBeNull();
  });
});
