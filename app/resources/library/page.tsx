import type { Metadata } from "next";
import MyLibraryScreen from "../components/MyLibraryScreen";

export const metadata: Metadata = { title: "My library · Resources" };

// Under app/resources/layout.tsx, so the same access check and noindex headers apply as everywhere in Resources.
export default function MyLibraryPage() {
  return <MyLibraryScreen />;
}
