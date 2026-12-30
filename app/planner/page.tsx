import StudioPlannerScreen from "@/app/components/planner/studio/StudioPlannerScreen";

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ planId?: string }>;
}) {
  const { planId } = await searchParams;
  return <StudioPlannerScreen initialPlanKey={planId} />;
}
