import { redirect } from "next/navigation";

/** Studio lives in the System Hub's admin area now; this address keeps old links working. */
export default function BackgroundStudioRedirect() {
  redirect("/settings/studio");
}
