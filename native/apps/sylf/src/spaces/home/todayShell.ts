// The shell hooks and components Today's destination uses, gathered at the home folder so destinations/today/ stays inside the boundary the lint rule enforces.
export { useLiveBackend, useOptionalResource } from "../../shell/backend";
export { describeFailureText } from "../../shell/account/failure";
export { Bars, type Bar } from "../../shell/charts/Bars";
export { WeeklyQuestInline } from "../../shell/charts/WeeklyQuestCard";
export { useHomeNavigation, useSessionState, useSpacesStore, useStudySession } from "../../shell/context";
export { useEnterFocus } from "../../shell/focus/enter";
export { useFocusEnvironmentOpen } from "../../shell/focus/environment";
export { RESOURCE_KEYS, joinInFlightHomeBootstrap, useMutationSync, useSubjectColour, useSubjects } from "../../shell/live";
