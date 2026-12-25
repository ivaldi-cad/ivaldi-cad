// The new screen's own icons (step S3), from the page Dave approved on 24 Dec 2026 and the old screen: 24 px grid, the part a tool changes in blue.
// Paths are split by "|"; one that starts with a dot is the blue one. Decoration only: the word beside it names the tool.
const PATHS = {
  plane: "M3 17l6 3 12-6-6-3z|.M9 14l8-10 2.4 1.8-8 10-3 1.2z",
  line: "M5 19L19 5|.M3.5 17.5h3v3h-3zM17.5 3.5h3v3h-3z",
  rect: "M4 7h16v11H4z|.M4 4h16M4 2.8v2.4M20 2.8v2.4",
  circle: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M4 12h16",
  arc: "M4 18A14 14 0 0118 5|.M2.5 16.500h3v3h-3zM16.5 3.500h3v3h-3z",
  slot: "M8 7h8a5 5 0 010 10H8A5 5 0 018 7z|.M8 12h8",
  polygon: "M8 4h8l4 8-4 8H8l-4-8z",
  size: "M4 6v12M20 6v12|.M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
  locks: "M5 5v14M19 5v14|.M9 10h6M9 14h6",
  lock: "M6 11h12v9H6z|M8.5 11V8a3.5 3.5 0 017 0v3|.M9 15.5h6",
  trim: "M4 20L20 4|.M5 5l14 14",
  offset: "M4 7h16v11H4z|.M4 4h16M4 2.8v2.4M20 2.8v2.4",
  guide: "M5 19L19 5|.M3.5 17.5h3v3h-3zM17.5 3.5h3v3h-3z",
  project: "M20 4v16H8|.M4 12h10M10 8l4 4-4 4",
  extrude: "M4 16l8 4 8-4-8-4z|.M12 13V3M8.5 6.5L12 3l3.5 3.5",
  pull: "M4 17h16v4H4z|.M12 3v11M8.5 6.500L12 3l3.5 3.5M8.5 10.500L12 14l3.500-3.5",
  revolve: "M12 3v18|M12 6h5v12h-5|.M5 8c-2 2.6-2 5.4 0 8l1.8-2.6",
  loft: "M4 17c5 3 11 3 16 0|M8 6c2.500 1.500 5.500 1.500 8 0|.M4 17L8 6M20 17L16 6",
  hole: "M3 12l9-5 9 5-9 5z|.M12 9.8c2 0 3.4.9 3.4 2.2s-1.4 2.2-3.4 2.2-3.4-.9-3.4-2.2S10 9.8 12 9.8z|M3 12v3l9 5 9-5v-3",
  member: "M3 15l14-9 4 2.5-14 9z|.M3 15v3l4 2.500v-3",
  frame: "M3 4h18v16H3zM7 8h10v8H7z|.M3 4l4 4M21 4l-4 4M3 20l4-4M21 20l-4-4",
  fillet: "M5 20V12a7 7 0 017-7h8|.M5 5h3M5 5v3",
  chamfer: "M5 20v-8l7-7h8|.M5 5h3M5 5v3",
  shell: "M4 5v14h16V5h-4v10H8V5z",
  combine: "M4 9h10v10H4z|.M10 5h10v10H10z",
  pattern: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4z|.M15 15h5v5h-5z",
  mirror: "M9 6v12L3 18z|.M12 3v18|M15 6v12l6 0z",
  move: "M5 12h14M15 8l4 4-4 4",
  measure: "M3 16L16 3l5 5L8 21z|.M8 11l2 2M11 8l3 3M14 5l2 2",
  section: "M4 4h16v16H4z|.M4 20L20 4",
  cutlist: "M9 6h11M9 12h11M9 18h11|.M4 6h1.500M4 12h1.500M4 18h1.5",
  checks: "M4 4h16v16H4z|.M8 12l3 3 5-6",
  rules: "M5 3h14v18H5z|.M8 8h2M8 12h2M8 16h2|M12 8h4M12 12h4M12 16h4",
  parts: "M12 3l8 4.500v9L12 21l-8-4.500v-9z|.M4 7.500l8 4.5 8-4.500M12 12v9",
  sizes: "M3 9h18v6H3z|.M7 9v3M11 9v4M15 9v3M19 9v4",
  surface: "M4 16c4-8 12 0 16-8|.M4 16v3c4-8 12 0 16-8V8",
  mesh: "M4 6l8-2 8 2v12l-8 2-8-2z|.M4 6l8 6 8-6M12 12v8M4 18l8-6 8 6",
  bolt: "M8 4h8v5H8z|.M10 9v11h4V9M10 13h4M10 16.500h4",
  joint: "M8 8a3 3 0 110 6 3 3 0 010-6z|.M10.500 12.500L20 17M10 9l9-4",
  bend: "M3 17h9l6-10|.M12 17l2-3.4",
  flat: "M3 18h10l5-12|.M13 18l1-2.4",
  whole: "M12 3l8 4v10l-8 4-8-4V7z|.M4 7l8 4 8-4M12 11v10",
  library: "M3 6h7l2 2h9v11H3z|.M7 12h4v4H7zM14 12h4M14 16h4",
  look: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M12 4v16M12 7h5.500M12 10h7.500M12 13h7.500M12 16h5.5",
  find: "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13z|.M15.5 15.500L20.5 20.5",
  panes: "M3 5h18v14H3z|.M9 5v14M9 12h12",
  ai: "M4 5h16v11h-8l-5 4v-4H4z|.M8 10.500h8",
  help: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M9.8 10a2.3 2.3 0 114 1.500c-1 .8-1.8 1.2-1.8 2.300M12 16.500v.2",
  undo: "M9 7L4 12l5 5|M4 12h10a5 5 0 015 5v1",
  redo: "M15 7l5 5-5 5|M20 12H10a5 5 0 00-5 5v1",
  foldup: "M5 5h14|.M7 15l5-5 5 5",
  folddown: "M5 5h14|.M7 11l5 5 5-5",
  down: "M7 10l5 5 5-5",
  grip: "M9 6h.1M9 12h.1M9 18h.1M15 6h.1M15 12h.1M15 18h.1",
  close: "M6 6l12 12M18 6L6 18",
  eye: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z|.M12 9.500a2.5 2.5 0 100 5 2.5 2.5 0 000-5z",
  hide: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z|.M5 19L19 5",
  home: "M4 11l8-7 8 7v9H4z",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  edit: "M4 20l4-1L19 8l-3-3L5 16z|.M14 7l3 3",
  off: "M7 7a7 7 0 1010 0|.M12 3v9",
  del: "M6 8h12l-1 12H7z|.M4 8h16M9 8V5h6v3",
  pickface: "M4 17V9l8-4 8 4v8l-8 4z|.M4 9l8 4 8-4-8-4z",
  pickhole: "M3 12l9-5 9 5-9 5z|.M12 9.5c2.2 0 3.6 1 3.6 2.5s-1.4 2.5-3.6 2.5-3.6-1-3.6-2.5 1.4-2.500 3.6-2.5z",
  more: "M6 12h.1M12 12h.1M18 12h.1",
  part: "M12 3l8 4.500v9L12 21l-8-4.500v-9z|.M4 7.500l8 4.5 8-4.500M12 12v9",
  weigh: "M3 16L16 3l5 5L8 21z|.M8 11l2 2M11 8l3 3M14 5l2 2",
  finish: "M4 12.500l5.5 5.500L20 6.5",
  send: "M5 12h13|.M13 7l5 5-5 5",
  appearance: "M12 4a8 8 0 100 16z|M12 4a8 8 0 010 16",
  xray: "M4 4h16v16H4z M8 8h8v8H8z",
  explode: "M12 3v5M12 16v5M3 12h5M16 12h5M10 10h4v4h-4z",
  plate: "M4 6h16v12H4z M8 10h.01M16 14h.01",
  oldscreen: "M12 4a8 8 0 11-7.5 5.2|M4 4v5h5|.M12 8v4.500l3 1.8",
};
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name].split("|").map((d) => <path class={d[0] === "." ? "acc" : undefined} d={d.replace(".M", "M")} />)}
    </svg>
  );
}

/** The brand B mark (docs/brand/ivaldi-cad-icon.svg), its ink in the text colour. */
export function Mark() {
  return (
    <svg class="mk" viewBox="0 0 100 100" aria-hidden="true">
      <path d="M8 26V8h18M74 8h18v18M92 74v18H74M26 92H8V74" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="square" />
      <path d="M33 23H67M33 77H67" stroke="currentColor" stroke-width="4" />
      <path d="M50 36V64" stroke="#15B0DE" stroke-width="6" />
      <path d="M50 24.5L41 39H59Z M50 75.5L41 61H59Z" fill="#15B0DE" />
    </svg>
  );
}
