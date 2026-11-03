// The one place that picks the map provider.
// To switch to Apple MapKit JS later: build ./mapkit with the same exports and change these imports.
export { createMap } from "./maptiler";
export { searchPlaces, lookupArea } from "./maptiler/search";
export * from "./types";

/** Opens turn-by-turn directions: Apple Maps on iPhone/iPad, Google Maps elsewhere. */
export function directionsUrl(lat: number, lng: number, app?: "apple" | "google"): string {
  const isApple =
    typeof navigator !== "undefined" &&
    /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) &&
    "ontouchend" in document;
  const useApple = app ? app === "apple" : isApple;
  return useApple
    ? `https://maps.apple.com/?daddr=${lat},${lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
