/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StudyTogetherButton } from "@/app/social/components/study/StudyTogetherButton";

describe("StudyTogetherButton", () => {
  it("renders the idle icon and fires onClick", () => {
    const onClick = vi.fn();
    render(<StudyTogetherButton onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Study together" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("study-live-dot")).toBeNull();
  });

  it("shows a live dot and join label when the room is active", () => {
    render(<StudyTogetherButton variant="pill" onClick={() => {}} count={3} />);
    expect(screen.getByRole("button", { name: "Join · 3 studying" })).toBeTruthy();
    expect(screen.getByTestId("study-live-dot")).toBeTruthy();
  });

  it("is disabled while loading", () => {
    render(<StudyTogetherButton variant="pill" onClick={() => {}} loading />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
