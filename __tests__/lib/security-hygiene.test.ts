// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";
import {
  escapeHtml,
  resetEmailTransportCacheForTests,
  sendSecurityOtpEmail,
  sendVerificationEmail,
} from "@/lib/email";
import { proxy } from "@/proxy";

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(),
  },
}));

describe("Security & Hygiene Regressions", () => {
  const emailEnvKeys = [
    "SMTP_USER",
    "SMTP_PASS",
    "GMAIL_USER",
    "GMAIL_APP_PASSWORD",
    "SMTP_HOST",
    "SMTP_PORT",
    "RESEND_API_KEY",
    "EMAIL_FROM",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    resetEmailTransportCacheForTests();
    for (const key of emailEnvKeys) vi.stubEnv(key, "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("parseStrictPositiveInt", () => {
    it("accepts strictly positive safe integers and rejects invalid inputs", () => {
      expect(parseStrictPositiveInt("1")).toBe(1);
      expect(parseStrictPositiveInt("42")).toBe(42);
      expect(parseStrictPositiveInt(99)).toBe(99);

      for (const bad of [
        "0",
        "-1",
        "12abc",
        "1.5",
        "",
        " 12 ",
        "NaN",
        "9007199254740992", // MAX_SAFE_INTEGER + 1
        0,
        -5,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        null,
        undefined,
        {},
      ]) {
        expect(parseStrictPositiveInt(bad), `expected ${String(bad)} to fail`).toBeNull();
      }
    });

    it("readJsonBody returns 400 on malformed or non-object JSON and parses valid objects", async () => {
      const badJson = new NextRequest("https://sylf.app/api/test", {
        method: "POST",
        body: "{not-valid-json",
      });
      const r1 = await readJsonBody(badJson);
      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.response.status).toBe(400);

      const arrayJson = new NextRequest("https://sylf.app/api/test", {
        method: "POST",
        body: JSON.stringify([1, 2, 3]),
      });
      const r2 = await readJsonBody(arrayJson);
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.response.status).toBe(400);

      const goodJson = new NextRequest("https://sylf.app/api/test", {
        method: "POST",
        body: JSON.stringify({ hello: "world" }),
      });
      const r3 = await readJsonBody<{ hello: string }>(goodJson);
      expect(r3.ok).toBe(true);
      if (r3.ok) expect(r3.data.hello).toBe("world");
    });
  });

  describe("lib/email.ts HTML escaping, fail-closed production, and pooled transport", () => {
    it("escapes all HTML metacharacters", () => {
      expect(escapeHtml(`<img src="x" onerror='alert(1)'> & test`)).toBe(
        "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; test"
      );
    });

    it("fails closed in production and never logs OTP codes or verification links", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const verifyRes = await sendVerificationEmail({
        to: "user@example.com",
        name: "<b>Admin</b>",
        verificationUrl: "https://sylf.app/verify?token=SUPER_SECRET_TOKEN",
      });
      expect(verifyRes.sent).toBe(false);

      const otpRes = await sendSecurityOtpEmail({
        to: "user@example.com",
        name: "<script>alert(1)</script>",
        code: "987654",
        action: "DELETE_ACCOUNT",
      });
      expect(otpRes.sent).toBe(false);

      const allLogged = [
        ...logSpy.mock.calls.flat().map(String),
        ...errSpy.mock.calls.flat().map(String),
      ].join("\n");
      expect(allLogged).not.toContain("SUPER_SECRET_TOKEN");
      expect(allLogged).not.toContain("987654");
    });

    it("escapes recipientName in HTML and reuses one pooled SMTP transport across sends", async () => {
      vi.stubEnv("SMTP_USER", "mailer@sylf.study");
      vi.stubEnv("SMTP_PASS", "app-secret");
      const sendMail = vi.fn().mockResolvedValue({ messageId: "ok" });
      vi.mocked(nodemailer.createTransport).mockReturnValue({
        sendMail,
      } as unknown as ReturnType<typeof nodemailer.createTransport>);
      vi.spyOn(console, "log").mockImplementation(() => {});

      await sendVerificationEmail({
        to: "user@example.com",
        name: `<img src=x onerror="alert(1)">`,
        verificationUrl: "https://sylf.app/verify?t=abc&x=1",
      });
      await sendSecurityOtpEmail({
        to: "user@example.com",
        name: `<script>evil()</script>`,
        code: "123456",
        action: "CHANGE_EMAIL",
      });

      expect(nodemailer.createTransport).toHaveBeenCalledTimes(1);
      expect(nodemailer.createTransport).toHaveBeenCalledWith(
        expect.objectContaining({ pool: true })
      );

      const verifyHtml = String(sendMail.mock.calls[0][0].html);
      expect(verifyHtml).not.toContain("<img src=x");
      expect(verifyHtml).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");

      const otpHtml = String(sendMail.mock.calls[1][0].html);
      expect(otpHtml).not.toContain("<script>");
      expect(otpHtml).toContain("&lt;script&gt;evil()&lt;/script&gt;");
    });
  });

  describe("proxy.ts production dev-API blocking & protected routes", () => {
    it("returns 404 for /api/dev/* and /dev/* in production", async () => {
      vi.stubEnv("NODE_ENV", "production");
      for (const route of ["/api/dev", "/api/dev/probe", "/dev", "/dev/showcase"]) {
        const res = await proxy(new NextRequest(`https://sylf.app${route}`));
        expect(res.status, `expected 404 for ${route}`).toBe(404);
      }
    });

    it("redirects unauthenticated visitors on /shop, /studio, /admin, and /focus-party to /login", async () => {
      vi.stubEnv("PRELAUNCH_MODE", "false");
      for (const route of ["/shop", "/studio", "/admin", "/focus-party/42"]) {
        const res = await proxy(new NextRequest(`https://sylf.app${route}`));
        expect(res.status, `expected redirect for ${route}`).toBe(307);
        expect(res.headers.get("location")).toContain("/login?redirect=");
      }
    });
  });

  describe("lib/rate-limit.ts atomic Lua execution", () => {
    it("uses redis.eval with atomic INCR + EXPIRE instead of separate set + incr", async () => {
      const evalMock = vi.fn().mockResolvedValue([1, 60]);
      const setMock = vi.fn();
      const incrMock = vi.fn();

      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      vi.doMock("@/lib/redis", () => ({
        getRedisInstance: () => ({
          eval: evalMock,
          set: setMock,
          incr: incrMock,
        }),
      }));

      const { rateLimit } = await import("@/lib/rate-limit");
      const res = await rateLimit("test-atomic-key", { limit: 5, windowMs: 60_000 });
      expect(res).toEqual({ allowed: true, retryAfterSeconds: 0 });
      expect(evalMock).toHaveBeenCalledTimes(1);
      expect(setMock).not.toHaveBeenCalled();
      expect(incrMock).not.toHaveBeenCalled();

      // Exceeded case
      evalMock.mockResolvedValueOnce([6, 42]);
      const blocked = await rateLimit("test-atomic-key", { limit: 5, windowMs: 60_000 });
      expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 42 });

      vi.doUnmock("@/lib/redis");
    });
  });

  describe("lib/cache-service.ts bounded global rankings & targeted rank query", () => {
    it("bounds getCachedGlobalRankings to top 100 ordered by level/currentXP and computes exact rank via count", async () => {
      const findMany = vi.fn().mockResolvedValue([]);
      const findUnique = vi.fn().mockResolvedValue({ level: 10, currentXP: 250 });
      const count = vi.fn().mockResolvedValue(41);

      vi.resetModules();
      vi.doMock("next/cache", () => ({
        unstable_cache: (fn: unknown) => fn,
        revalidateTag: vi.fn(),
      }));
      vi.doMock("@/lib/redis", () => ({
        cachedWithRedis: (_key: string, _ttl: number, fn: () => Promise<unknown>) => fn(),
        invalidateRedisKeys: vi.fn().mockResolvedValue(undefined),
      }));
      vi.doMock("@/lib/prisma", () => ({
        prisma: { user: { findMany, findUnique, count } },
      }));

      const { getCachedGlobalRankings, getUserGlobalRank, GLOBAL_RANKINGS_LIMIT } = await import(
        "@/lib/cache-service"
      );

      await getCachedGlobalRankings();
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ level: "desc" }, { currentXP: "desc" }],
          take: GLOBAL_RANKINGS_LIMIT,
        })
      );
      expect(GLOBAL_RANKINGS_LIMIT).toBe(100);

      expect(await getUserGlobalRank(7)).toBe(42);
      expect(count).toHaveBeenCalledWith({
        where: {
          OR: [{ level: { gt: 10 } }, { level: 10, currentXP: { gt: 250 } }],
        },
      });

      vi.doUnmock("next/cache");
      vi.doUnmock("@/lib/redis");
      vi.doUnmock("@/lib/prisma");
    });

    it("GET /api/user/rankings keeps friends outside top-100 visible, computes currentUserRank outside top-100, and returns full totalPlayers", async () => {
      const top100Entry = {
        id: 1,
        username: "top_scholar",
        name: "Top Scholar",
        hunterRank: "S",
        level: 99,
        currentXP: 5000,
        totalStudyMinutes: 6000,
        studyHours: 100,
        streakDays: 80,
        questsCompleted: 200,
        privacy: { profileVisibility: "PUBLIC", showRank: "PUBLIC", showStudyHours: "PUBLIC" },
      };

      const viewerRow = {
        id: 250,
        username: "viewer_outside_top100",
        name: "Viewer",
        hunterRank: "C",
        level: 5,
        currentXP: 100,
        totalStudyMinutes: 300,
        streakDays: 3,
        privacy: { profileVisibility: "PUBLIC", showRank: "PUBLIC", showStudyHours: "PUBLIC" },
        _count: { quests: 4 },
      };

      const friendOutsideRow = {
        id: 251,
        username: "friend_outside_top100",
        name: "Friend",
        hunterRank: "B",
        level: 8,
        currentXP: 200,
        totalStudyMinutes: 480,
        streakDays: 6,
        privacy: { profileVisibility: "FRIENDS", showRank: "FRIENDS", showStudyHours: "FRIENDS" },
        _count: { quests: 7 },
      };

      const friendshipFindMany = vi.fn().mockResolvedValue([{ userId: 250, friendId: 251 }]);
      const userFindMany = vi.fn().mockResolvedValue([viewerRow, friendOutsideRow]);
      const userFindUnique = vi.fn().mockResolvedValue({
        level: 5,
        currentXP: 100,
        totalStudyMinutes: 300,
        streakDays: 3,
      });
      const userCount = vi.fn().mockImplementation(async (args?: { where?: unknown }) => {
        // Full totalPlayers count vs targeted rank count
        return args?.where ? 249 : 1500;
      });

      vi.resetModules();
      vi.doMock("next/cache", () => ({
        unstable_cache: (fn: unknown) => fn,
        revalidateTag: vi.fn(),
      }));
      vi.doMock("@/lib/redis", () => ({
        cachedWithRedis: (_key: string, _ttl: number, fn: () => Promise<unknown>) => fn(),
        invalidateRedisKeys: vi.fn().mockResolvedValue(undefined),
      }));
      vi.doMock("@/lib/auth-server", () => ({
        getSession: vi.fn().mockResolvedValue({ userId: 250 }),
      }));
      vi.doMock("@/lib/prisma", () => ({
        prisma: {
          friendship: { findMany: friendshipFindMany },
          user: {
            findMany: vi.fn().mockImplementation(async (args?: { where?: { id?: { in?: number[] } } }) => {
              if (args?.where?.id?.in) return userFindMany(args);
              return [
                {
                  ...top100Entry,
                  _count: { quests: top100Entry.questsCompleted },
                },
              ];
            }),
            findUnique: userFindUnique,
            count: userCount,
          },
          quest: { groupBy: vi.fn().mockResolvedValue([]) },
        },
      }));

      const { GET } = await import("@/app/api/user/rankings/route");
      const res = await GET(new NextRequest("https://sylf.app/api/user/rankings?sortBy=studyHours"));
      expect(res.status).toBe(200);
      const data = await res.json();

      // Viewer & friend outside top-100 both appear in friends, sorted by studyHours
      expect(data.friends.map((f: { id: number }) => f.id)).toEqual([251, 250]);
      expect(data.friends[0].friendRank).toBe(1);
      expect(data.friends[1].friendRank).toBe(2);
      // Viewer outside top-100 gets real rank from targeted COUNT(*)
      expect(data.currentUserRank).toBe(250);
      // Full player roster count (not capped at 100)
      expect(data.totalPlayers).toBe(1500);
      // Global top slice still returns top player
      expect(data.global.map((g: { id: number }) => g.id)).toEqual([1]);

      vi.doUnmock("next/cache");
      vi.doUnmock("@/lib/redis");
      vi.doUnmock("@/lib/auth-server");
      vi.doUnmock("@/lib/prisma");
    });
  });

  describe("app/api/waitlist/route.ts P2002 race reuse & GET rate limit", () => {
    it("reuses parsed email on P2002 race without re-reading body and rate-limits GET", async () => {
      const existing = {
        email: "race@example.com",
        referralCode: "sylf-race1234",
        referralCount: 1,
        scholarClass: "SCHOLAR",
        targetExam: "MCAT",
        createdAt: new Date("2026-09-01T00:00:00Z"),
      };
      const $transaction = vi.fn().mockRejectedValue({
        code: "P2002",
        meta: { target: ["email"] },
      });
      const findUnique = vi.fn().mockResolvedValue(existing);
      const count = vi.fn().mockResolvedValue(12);

      vi.resetModules();
      vi.doMock("@/lib/prisma", () => ({
        prisma: {
          $transaction,
          waitlistEntry: { findUnique, count },
        },
      }));
      vi.doMock("@/lib/email", () => ({
        sendWaitlistWelcomeEmail: vi.fn().mockResolvedValue({ sent: true, provider: "console_dev" }),
      }));

      const { POST, GET } = await import("@/app/api/waitlist/route");

      const postReq = new NextRequest("https://sylf.app/api/waitlist", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.10", "content-type": "application/json" },
        body: JSON.stringify({ email: "RACE@example.com" }),
      });
      const postRes = await POST(postReq);
      expect(postRes.status).toBe(200);
      const postData = await postRes.json();
      expect(postData).toMatchObject({
        success: true,
        alreadyRegistered: true,
        referralCode: "sylf-race1234",
        position: 12,
      });

      // Verify GET /api/waitlist enforces rate limit (30/window) even when UA changes
      let lastStatus = 200;
      for (let i = 0; i < 31; i++) {
        const getReq = new NextRequest("https://sylf.app/api/waitlist?code=sylf-race1234", {
          method: "GET",
          headers: {
            "x-vercel-forwarded-for": "198.51.100.99",
            "user-agent": `rotator-${i}`,
          },
        });
        const getRes = await GET(getReq);
        lastStatus = getRes.status;
      }
      expect(lastStatus).toBe(429);

      vi.doUnmock("@/lib/prisma");
      vi.doUnmock("@/lib/email");
    });
  });

  describe("Static hygiene checks for login redirect & error boundaries", () => {
    const root = process.cwd();

    it("rejects backslash open redirects and validates same-origin URL in app/login/page.tsx", () => {
      const loginSource = fs.readFileSync(path.join(root, "app/login/page.tsx"), "utf8");
      expect(loginSource).toContain('!redirectTarget.startsWith("/\\\\")');
      expect(loginSource).toContain("new URL(redirectTarget, window.location.origin).origin ===\n              window.location.origin");
    });

    it("defines app/error.tsx, app/global-error.tsx, and app/not-found.tsx with semantic tokens", () => {
      for (const file of ["app/error.tsx", "app/global-error.tsx", "app/not-found.tsx"]) {
        const fullPath = path.join(root, file);
        expect(fs.existsSync(fullPath), `${file} must exist`).toBe(true);
        const content = fs.readFileSync(fullPath, "utf8");
        expect(content).toContain("var(--app-canvas");
        expect(content).toContain("var(--surface-1");
        expect(content).toContain("var(--text-primary");
      }
    });

    it("uses realtime.setAuth and clears channels/client on logout in lib/supabase-browser.ts", () => {
      const source = fs.readFileSync(path.join(root, "lib/supabase-browser.ts"), "utf8");
      expect(source).toContain("removeAllChannels()");
      expect(source).toContain('realtime.setAuth("")');
      expect(source).toContain("sb.realtime.setAuth(jwt)");
      expect(source).not.toContain("refresh_token: jwt");
    });
  });
});
