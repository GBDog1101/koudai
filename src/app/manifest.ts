import type { MetadataRoute } from "next";

// Install info for "Add to Home Screen" / 安裝應用程式: name, icon, opens full screen on the map.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pokodai 口袋",
    short_name: "Pokodai",
    description: "不看陌生人的星星,看朋友的排名",
    lang: "zh-Hant-TW",
    start_url: "/map",
    scope: "/",
    display: "standalone",
    background_color: "#F0F5F3",
    theme_color: "#F5F6F2",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // The pin sits well inside the middle, so Android can crop the same picture to a circle or rounded square.
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
