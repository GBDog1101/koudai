import { brandImage, OG_ALT, OG_SIZE } from "@/lib/og";

// The logo picture under any pasted Pokodai link that has no picture of its own
// (invites, feed shares, the login page…). Made once when the site is built.
export const alt = OG_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return brandImage();
}
