import { describe, expect, it } from "vitest";
import { formatSystemNotification } from "@/lib/notification-preferences";

describe("formatSystemNotification", () => {
  it("formats new minimal tagged notifications accurately", () => {
    expect(formatSystemNotification({ type: "QUEST", content: "[QUEST_COMPLETE] Calculus Drill\n+120 XP · +60 Sylph" })).toEqual({
      label: "QUEST",
      tone: "success",
      title: "Calculus Drill",
      detail: "+120 XP · +60 Sylph",
      href: "/objectives",
    });

    expect(formatSystemNotification({ type: "QUEST", content: "[QUEST_FAILED] Read Chapter 4\nLate · -10 HP" })).toEqual({
      label: "QUEST",
      tone: "danger",
      title: "Read Chapter 4",
      detail: "Late · -10 HP",
      href: "/objectives",
    });

    expect(formatSystemNotification({ type: "QUEST", content: "[QUEST_FAILED] Read Chapter 4\n-0 HP" })).toEqual({
      label: "QUEST",
      tone: "danger",
      title: "Read Chapter 4",
      detail: "Missed deadline",
      href: "/objectives",
    });

    expect(formatSystemNotification({ type: "SYSTEM", content: "[GOAL] Finals Prep\n4w · INTENSE" })).toEqual({
      label: "GOAL",
      tone: "accent",
      title: "Finals Prep",
      detail: "4w · INTENSE",
      href: "/objectives",
    });

    expect(formatSystemNotification({ type: "WARNING", content: "[TIMELINE] Finals Prep\nUpdated to 2w · EXTREME" })).toEqual({
      label: "TIMELINE",
      tone: "warning",
      title: "Finals Prep",
      detail: "Updated to 2w · EXTREME",
      href: "/objectives",
    });

    expect(formatSystemNotification({ type: "REWARD", content: "[MASTERY] Integration\n+3 Subject SP" })).toEqual({
      label: "MASTERY",
      tone: "success",
      title: "Integration",
      detail: "+3 Subject SP",
      href: "/dashboard",
    });

    expect(formatSystemNotification({ type: "REWARD", content: "[APEX] Calculus (MATH)\n+5,000 XP · +500 Sylph · +1 SP" })).toEqual({
      label: "APEX",
      tone: "success",
      title: "Calculus (MATH)",
      detail: "+5,000 XP · +500 Sylph · +1 SP",
      href: "/dashboard",
    });

    expect(formatSystemNotification({ type: "REWARD", content: "[ACHIEVEMENT] Night Owl\n+50 SYLPH" })).toEqual({
      label: "TROPHY",
      tone: "success",
      title: "Night Owl",
      detail: "+50 SYLPH",
      href: "/settings/achievements",
    });

    expect(formatSystemNotification({ type: "LEVEL_UP", content: "[LEVEL_UP] Level 10 · D-Rank\n+3000 Sylph · +7 SP" })).toEqual({
      label: "LEVEL UP",
      tone: "accent",
      title: "Level 10 · D-Rank",
      detail: "+3000 Sylph · +7 SP",
      href: "/dashboard",
    });

    expect(formatSystemNotification({ type: "STREAK", content: "[STREAK] Weekly goal hit · 4w streak\n+200 Sylph" })).toEqual({
      label: "STREAK",
      tone: "warning",
      title: "Weekly goal hit · 4w streak",
      detail: "+200 Sylph",
      href: "/dashboard",
    });

    expect(formatSystemNotification({ type: "WARNING", content: "[HP_PENALTY] Daily goal missed (30m/120m)\n-15 HP" })).toEqual({
      label: "ALERT",
      tone: "danger",
      title: "Daily goal missed (30m/120m)",
      detail: "-15 HP",
      href: "/dashboard",
    });

    expect(formatSystemNotification({ type: "INFO", content: "[REMINDER] Physics Lecture\n2026-12-20 · 09:00" })).toEqual({
      label: "REMINDER",
      tone: "accent",
      title: "Physics Lecture",
      detail: "2026-12-20 · 09:00",
      href: "/calendar",
    });

    expect(formatSystemNotification({ type: "INFO", content: "[FRIEND_REQUEST] Alice (@alice)\nSent you a friend request" })).toEqual({
      label: "FRIEND",
      tone: "accent",
      title: "Alice (@alice)",
      detail: "Sent you a friend request",
      href: "/social",
    });

    expect(formatSystemNotification({ type: "INFO", content: "[GROUP_ADDED] Study Guild\nAdded by Alice (@alice)" })).toEqual({
      label: "GROUP",
      tone: "accent",
      title: "Study Guild",
      detail: "Added by Alice (@alice)",
      href: "/social",
    });
  });

  it("parses legacy rows with literal \\n\\n, markdown bold, and multi-paragraph text", () => {
    // Missing PostgreSQL E'...' produced literal \n\n in production DB rows
    expect(
      formatSystemNotification({
        type: "REWARD",
        content:
          "**🏆 QUEST COMPLETED: Organic Chemistry**\\n\\nTarget Duration: 45 mins.\\n\\nRewards Claimed: **+150 XP** • **+75 Sylph**.",
      })
    ).toEqual({
      label: "QUEST",
      tone: "success",
      title: "Organic Chemistry",
      detail: "+150 XP · +75 Sylph",
      href: "/objectives",
    });

    expect(
      formatSystemNotification({
        type: "REWARD",
        content:
          "**🎯 SYLLABUS NODE MASTERED: Limits**\\n\\nYou achieved 100% mastery on node **N1_1**!\\n\\nReward Minted: **+3 Subject SP**.",
      })
    ).toEqual({
      label: "MASTERY",
      tone: "success",
      title: "Limits",
      detail: "+3 Subject SP",
      href: "/dashboard",
    });

    expect(
      formatSystemNotification({
        type: "WARNING",
        content:
          '[TIMELINE COMPRESSED]\n\nGoal: "Finals Prep"\nNew Timeline: 4 weeks\nNew Effort Level: INTENSE\n\nSylvie has re-evaluated your timeline.',
      })
    ).toEqual({
      label: "TIMELINE",
      tone: "warning",
      title: "Finals Prep",
      detail: "Updated to 4w · INTENSE",
      href: "/objectives",
    });

    // Legacy HP penalty must NEVER be badged STREAK
    const hp = formatSystemNotification({
      type: "WARNING",
      content:
        "**Daily Focus Goal Missed**\n\nYou logged **20m** of study time on **2026-12-19** (Daily Target: **120m**).\n\nPenalty Applied: **-15 HP** (Current HP: 85/100).\n\n*Designate off-days as Rest Days in your Study Calendar to protect your HP and streaks.*",
    });
    expect(hp.label).toBe("ALERT");
    expect(hp.tone).toBe("danger");
    expect(hp.label).not.toBe("STREAK");
    expect(hp.detail).toBe("-15 HP");

    expect(
      formatSystemNotification({
        type: "WARNING",
        content: '**Quest Failed (Late)**\n\n"Essay Draft" was completed past its deadline of 2026-12-18.\n\nPenalty: -0 HP',
      })
    ).toEqual({
      label: "QUEST",
      tone: "danger",
      title: "Essay Draft",
      detail: "Late",
      href: "/objectives",
    });

    expect(
      formatSystemNotification({
        type: "INFO",
        content: '[GROUP_ADDED] **Ali (@ali)** added you to the group **"Study Group"**.',
      })
    ).toEqual({
      label: "GROUP",
      tone: "accent",
      title: "Study Group",
      detail: "Added by Ali (@ali)",
      href: "/social",
    });

    expect(
      formatSystemNotification({
        type: "INFO",
        content: "Calendar reminder · Chem Lab · 2026-12-20 · 14:00",
      })
    ).toEqual({
      label: "REMINDER",
      tone: "accent",
      title: "Chem Lab",
      detail: "2026-12-20 · 14:00",
      href: "/calendar",
    });
  });
});
