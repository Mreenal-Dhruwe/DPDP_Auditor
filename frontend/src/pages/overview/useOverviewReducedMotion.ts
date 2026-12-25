import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";
const getPreference = () => matchMedia(query).matches;
function subscribe(update: () => void) {
  const preference = matchMedia(query);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
}

export function useOverviewReducedMotion() {
  return useSyncExternalStore(subscribe, getPreference);
}
