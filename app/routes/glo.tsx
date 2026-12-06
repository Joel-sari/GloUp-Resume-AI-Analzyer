import { redirect } from "react-router";

// The Glo page is now "Rewards" (/rewards); old links land there.
export function loader() {
  return redirect("/rewards");
}

export default function GloRedirect() {
  return null;
}
