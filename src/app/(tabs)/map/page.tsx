import { Suspense } from "react";
import MapScreen from "@/components/map/MapScreen";

// 地圖 (Map) — the home of logging.
export default function MapPage() {
  return (
    <Suspense>
      <MapScreen />
    </Suspense>
  );
}
