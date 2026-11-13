// The app talks to the map only through these types.
// Today they're implemented with MapTiler + MapLibre (./maptiler). To switch to Apple MapKit JS,
// write ./mapkit with the same functions and change the one import in ./index.ts.

export interface LatLng {
  lat: number;
  lng: number;
}

/** Our category names. Map data gets sorted into these. */
export type CategoryName = "美食" | "咖啡廳" | "商店" | "景點";

/** A place the user has ranked: drawn with a tier stamp (and grouped into clusters when zoomed out). */
export interface PinBadge {
  text: string;
  bg: string;
  fg: string;
  border: string;
}

export interface MapPin extends LatLng {
  id: string;
  name: string;
  /** The tier stamp under the pin, already in the user's label pack. */
  badge: PinBadge;
  area: string | null;
  categoryId: number;
  categoryName: string;
  ring: string;
  text: string;
}

/** A not-yet-logged place from the map provider's own data. */
export interface MapPoi extends LatLng {
  /** Stable id from the provider, stored as places.source_id. */
  providerId: string;
  /** Stored as places.source. */
  source: string;
  name: string;
  categoryName: CategoryName | null;
}

/** A search result from the provider's place search. */
export interface PlaceResult extends LatLng {
  providerId: string;
  source: string;
  name: string;
  address: string | null;
  area: string | null;
  city: string | null;
  categoryName: CategoryName | null;
  /** Words that help guess the 細項, e.g. "ramen japanese". */
  hint: string;
  phone: string | null;
  hours: string | null;
}

export interface MapEvents {
  pinTap: (id: string) => void;
  poiTap: (poi: MapPoi) => void;
  backgroundTap: () => void;
  longPress: (at: LatLng) => void;
}

export interface MapOptions {
  center: LatLng;
  zoom: number;
  /** Ring/text colors per category name, for points of interest. */
  categoryColors: Record<string, { ring: string; text: string }>;
}

export interface PoiFilter {
  visible: boolean;
  categoryName: string | null;
  /** Hide points whose name matches a place the user already ranked (it shows as a badge instead). */
  hideNames: string[];
}

export interface MapController {
  setPins(pins: MapPin[]): void;
  setSelectedPin(id: string | null): void;
  setSelectedPoi(at: LatLng | null): void;
  setPoiFilter(filter: PoiFilter): void;
  flyTo(at: LatLng, opts?: { zoom?: number; offsetY?: number; instant?: boolean }): void;
  fitTo(points: LatLng[]): void;
  zoomIn(): void;
  zoomOut(): void;
  getCenter(): LatLng;
  showUserLocation(at: LatLng): void;
  /** Not-yet-logged places near a point, closest first. */
  nearbyPois(near: LatLng, limit: number): Promise<MapPoi[]>;
  destroy(): void;
}

export type CreateMap = (
  container: HTMLElement,
  options: MapOptions,
  events: MapEvents,
) => Promise<MapController>;
