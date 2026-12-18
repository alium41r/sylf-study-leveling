/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RoomOccupantsRow } from "@/app/social/components/study/RoomOccupantsRow";
import type { StudyRoomOccupant } from "@/lib/study-rooms/contracts";

function people(n: number): StudyRoomOccupant[] {
  return Array.from({ length: n }, (_, i) => ({
    userId: i + 1,
    username: `user${i + 1}`,
    name: `Person ${i + 1}`,
    avatarUrl: null,
    timerState: "FOCUSING",
    liveSeconds: 60,
  })) as StudyRoomOccupant[];
}

describe("RoomOccupantsRow", () => {
  it("renders nothing when the room is empty", () => {
    const { container } = render(<RoomOccupantsRow occupants={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("lists up to max people with no overflow chip", () => {
    render(<RoomOccupantsRow occupants={people(3)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText(/^\+/)).toBeNull();
  });

  it("collapses the rest into +N using the room total", () => {
    render(<RoomOccupantsRow occupants={people(8)} total={15} max={6} />);
    expect(screen.getByText("+9")).toBeTruthy();
    expect(screen.getByText("Person 6")).toBeTruthy();
    expect(screen.queryByText("Person 7")).toBeNull();
  });

  it("stack variant shows avatars and +N", () => {
    render(<RoomOccupantsRow occupants={people(5)} max={3} variant="stack" />);
    expect(screen.getByTestId("room-occupants-stack")).toBeTruthy();
    expect(screen.getByText("+2")).toBeTruthy();
  });
});
