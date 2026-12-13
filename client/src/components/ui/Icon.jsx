import React from 'react';

const paths = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M21 21l-5-5M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  user: 'M5 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  tools: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  commands: 'M4 6l5 5-5 5m8 1h8',
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  mic: 'M19 11a7 7 0 0 1-14 0m7 7v4m-4 0h8m-4-8a3 3 0 0 1-3-3V6a3 3 0 0 1 6 0v5a3 3 0 0 1-3 3Z',
  camera: 'M4 7h4l2-3h4l2 3h4v13H4zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  image: 'M4 4h16v16H4zM4 16l5-5 5 5 2-2 4 4m-5-9h.01',
  document: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  workspace: 'M3 7V5h7l2 2h9v13H3z',
  link: 'M10 14l4-4m-6 6-2 2a3 3 0 1 1-4-4l5-5a3 3 0 0 1 4 0m2 6a3 3 0 0 0 4 0l5-5a3 3 0 1 0-4-4l-2 2',
  exit: 'M10 5H4v14h6m-1-7h11m-4-4 4 4-4 4',
  alert: 'M12 3 2 20h20L12 3Zm0 6v4m0 3h.01',
};

export default function Icon({ name, size = 16 }) {
  const path = Object.hasOwn(paths, name) ? paths[name] : paths.tools;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}
