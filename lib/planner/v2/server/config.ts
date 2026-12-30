import "server-only";
import {
  STUDENT_RESOURCE_PROFILE,
  type StudentReadiness,
} from "../client/workspace";

export function studentWorkspaceEnabled(
  env: Record<string, string | undefined> = process.env
) {
  return (
    env.PLANNER_V2_DURABLE_CORE_ENABLED !== "false" &&
    env.PLANNER_V2_STUDENT_WORKSPACE_ENABLED !== "false"
  );
}

export async function studentReadiness(): Promise<StudentReadiness> {
  const status = {
    enabled: studentWorkspaceEnabled(),
    ready: false,
    reason: null as string | null,
    profile: STUDENT_RESOURCE_PROFILE,
  };
  if (!status.enabled)
    return {
      ...status,
      reason:
        "The student Planner preview has not been enabled in this deployment.",
    };
  if (!process.env.DEEPSEEK_API_KEY)
    return {
      ...status,
      reason:
        "The Planner provider is not configured. Your saved work is still available.",
    };
  const port = Number(process.env.PLANNER_WORKER_HEALTH_PORT ?? 8081);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return { ...status, reason: "The Planner worker health port is invalid." };
  try {
    const response = await fetch(`http://127.0.0.1:${port}/ready`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    const health = await response.json();
    if (
      response.ok &&
      health.ready === true &&
      health.compatible === true &&
      Array.isArray(health.compilerVersions) &&
      health.compilerVersions.includes(2)
    )
      return { ...status, ready: true };
  } catch {
    /* A missing worker is an actionable unavailable state, never a fake ready. */
  }
  return {
    ...status,
    reason:
      "The AI-first Planner worker is unavailable or incompatible. Start the compatible worker, then check again.",
  };
}
