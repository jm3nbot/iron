const paths = {
  note: "M5 3h14q2 0 2 2v9l-7 7H5q-2 0-2-2V5q0-2 2-2ZM14 21v-5q0-2 2-2h5M7 8h10M7 12h4",
  branch: "M6 8v8M6 13q12 0 12-5M6 8a3 3 0 1 1 0-6 3 3 0 1 1 0 6M18 8a3 3 0 1 1 0-6 3 3 0 1 1 0 6M6 22a3 3 0 1 1 0-6 3 3 0 1 1 0 6",
  wind: "M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 0-3-3M6 16h7a3 3 0 1 1-3 3",
  link: "M10 14l4-4M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2",
  share: "M9 12a4 4 0 1 1 0-8 4 4 0 1 1 0 8M2 20q0-5 7-5t7 5M19 6v6M16 9h6",
  dashboard: "M3 3h7v8H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 15h7v6H3z",
  now: "M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1",
  projects: "M2 7q0-2 2-2h6l2.5 3H20q2 0 2 2v8q0 2-2 2H4q-2 0-2-2ZM2 11h20",
  library: "M4 4v16M8 4v16M12 6v14M15 4l5 16",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  daily: "M20.5 7a9 9 0 1 0 .4 9M21 2v6h-6M8 12l3 3 5-6",
  agenda: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4M16 3v4M8 14h1M12 14h1M8 17h1",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0M16 16l5 5",
  menu: "M3 6h18M3 12h18M3 18h18",
  timer: "M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M9 2h6M12 6V2M18 8l2-2M12 14l3-3",
  play: "M6 4l13 8-13 8z",
  check: "M4 12l5 5L20 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  history: "M4 4v6h6M4 10a8 8 0 1 1 1 7M12 8v5l3 2",
  swap: "M3 8h16l-4-4M21 16H5l4 4",
  plus: "M5 12h14M12 5v14",
  sort: "M4 6h16M4 12h11M4 18h6",
  sun: "M2 17h20M6 20h12M6 17a6 6 0 0 1 12 0M12 3v4M4 7l2 2M20 7l-2 2M1 13h2M21 13h2",
};

export function Glyph({ name, size = 18 }: {name: keyof typeof paths; size?: number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={name === "play" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}
