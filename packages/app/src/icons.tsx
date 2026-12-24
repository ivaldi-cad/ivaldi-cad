// OLD SCREEN, on hold (Dave, 24 Dec 2026): look A is being replaced (PLAN.md S1 to S5). Add nothing new here.
// Look A's ribbon icons (H0 step 3, 13 Dec 2026): drawn here as plain SVG on a 24 px grid, 1.6 px stroke in the text
// colour, so no icon library (outside software, CLAUDE.md) is needed. Decoration only: each tool's word names it.
const paths: Record<string, string> = {
  xray: "M4 4h16v16H4z M8 8h8v8H8z",
  explode: "M12 3v5M12 16v5M3 12h5M16 12h5M10 10h4v4h-4z",
  assemble: "M12 4v4M12 16v4M4 12h4M16 12h4M9 9h6v6H9z",
  stop: "M7 7h10v10H7z",
  scratch: "M6 3h9l4 4v14H6z M12 10v7M8.5 13.5h7",
  plate: "M4 6h16v12H4z M8 10h.01M16 14h.01",
  member: "M4 17L17 4l3 3L7 20z",
  measure: "M3 17L17 3l4 4L7 21H3z M7 13l2 2M10 10l2 2M13 7l2 2",
  sizes: "M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M8 12h8",
  shop: "M6 3h9l4 4v14H6z M9 12h7M9 16h7",
  render: "M4 7h4l2-3h4l2 3h4v12H4z M12 10a3 3 0 100 6 3 3 0 100-6z",
  working: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5M12 12v9M12 12L4 7.5",
  quick: "M13 3L5 13h6l-1 8 8-10h-6z",
  template: "M4 5h16v14H4z M4 10h16M10 10v9",
  move: "M5 12h14M15 8l4 4-4 4",
  version: "M12 3v5 M12 16v5 M12 12m-4 0a4 4 0 108 0 4 4 0 10-8 0",
  home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  sketch: "M5 19V5 M5 19h14 M5 19L17 7 M15 5h4v4",
  draft: "M12 20h8M4 20l1-4 10-10 3 3L8 19z",
};

export function Icon({ name }: { name: keyof typeof paths | string }) {
  return (
    <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={paths[name] ?? ""} />
    </svg>
  );
}
