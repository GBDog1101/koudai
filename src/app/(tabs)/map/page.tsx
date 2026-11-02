import { Suspense } from "react";
import MapView from "@/components/map/MapView";

// 地圖 (Map)
export default function MapPage() {
  return (
    <Suspense>
      <MapView />
    </Suspense>
  );
}
