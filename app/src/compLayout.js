import { BarChartHorizontal, LayoutGrid, List } from "lucide-react";

export const VIEWS = [
  { id: "rows", label: "List View", short: "List", Icon: List },
  { id: "tiers", label: "Tier View", short: "Tiers", Icon: BarChartHorizontal },
  { id: "cards", label: "Card View with Champion Names", short: "Cards", Icon: LayoutGrid },
];

export function preferredLayout() {
  try {
    const layout = localStorage.getItem("hexcall:comp-layout");
    return VIEWS.some(v => v.id === layout) ? layout : "rows";
  } catch { return "rows"; }
}
