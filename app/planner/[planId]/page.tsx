import StudioPlannerScreen from "@/app/components/planner/studio/StudioPlannerScreen";

export default async function PlannerPlanPage({
  params,
}: {
  params: Promise<{ planId: string }>;
}) {
  const { planId } = await params;
  return <StudioPlannerScreen initialPlanKey={planId} />;
}
