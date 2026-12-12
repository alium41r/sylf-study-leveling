import { Suspense } from "react";
import RouteLoading from "../components/RouteLoading";
import NotesScreen from "./components/NotesScreen";
export default function NotesPage() {
  return (
    <Suspense fallback={<RouteLoading label="Opening Notes" />}>
      <NotesScreen />
    </Suspense>
  );
}
