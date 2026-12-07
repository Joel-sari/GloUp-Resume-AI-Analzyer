import type { Reward } from "./rewards";

// Each kind of reward glows in its own brand color, with our own rarity
// names (gold stays reserved for gains). Shared by the Rewards page and the
// reward reveal.
export const RARITY: Record<Reward["kind"], { label: string; glow: string; ring: string; text: string }> = {
  form: { label: "Radiant", glow: "rgba(249,115,22,0.45)", ring: "ring-[#fb923c]/45", text: "text-[#fdba74]" },
  emote: { label: "Dazzling", glow: "rgba(236,72,153,0.42)", ring: "ring-[#f472b6]/45", text: "text-[#f9a8d4]" },
  effect: { label: "Glimmering", glow: "rgba(52,211,153,0.4)", ring: "ring-[#34d399]/45", text: "text-[#6ee7b7]" },
  accessory: { label: "Shiny", glow: "rgba(56,189,248,0.4)", ring: "ring-[#38bdf8]/45", text: "text-[#7dd3fc]" },
  color: { label: "Bright", glow: "rgba(168,85,247,0.42)", ring: "ring-[#c084fc]/45", text: "text-[#d8b4fe]" },
};
