// The HUD's icon set, inline SVG so it stays sharp at any size and inherits the
// colour of whatever it sits in. No image files, no icon font.

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';

const PATHS = {
  sun: `
    <circle cx="12" cy="12" r="4.1" ${STROKE}/>
    <path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.35 5.35l1.65 1.65M17 17l1.65 1.65M18.65 5.35L17 7M7 17l-1.65 1.65" ${STROKE}/>`,
  sunCloud: `
    <circle cx="8.6" cy="8.4" r="3" ${STROKE}/>
    <path d="M8.6 2.6v1.6M3 8.4h1.6M5.1 4.9l1.1 1.1" ${STROKE}/>
    <path d="M8.2 19h8.6a3.4 3.4 0 0 0 .3-6.8 4.9 4.9 0 0 0-9.3-1.1A3.8 3.8 0 0 0 8.2 19Z" ${STROKE}/>`,
  cloud: `
    <path d="M7.2 18.5h9.3a3.9 3.9 0 0 0 .4-7.8 5.6 5.6 0 0 0-10.7-1.2 4.3 4.3 0 0 0 1 9Z" ${STROKE}/>`,
  snow: `
    <path d="M7 16.4h9a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-9.9-1.1A4 4 0 0 0 7 16.4Z" ${STROKE}/>
    <path d="M8.4 19.1v1.6M12 19.1v1.6M15.6 19.1v1.6" ${STROKE}/>`,
  storm: `
    <path d="M7.4 14.6h9.1a3.7 3.7 0 0 0 .3-7.4 5.4 5.4 0 0 0-10.2-1.1 4.1 4.1 0 0 0 .8 8.5Z" ${STROKE}/>
    <path d="M6.2 18.2 3.8 21M11.2 18.2 8.8 21M16.2 18.2l-2.4 2.8" ${STROKE}/>`,
  fog: `
    <path d="M4 9.4h16M2.8 13h15.4M5.6 16.6h13.2M8 20.2h9" ${STROKE}/>`,
  wind: `
    <path d="M3.4 8.2h9.8a2.6 2.6 0 1 0-2.6-2.6M3.4 12.6h13.2a2.6 2.6 0 1 1-2.6 2.6M3.4 17h6.4" ${STROKE}/>`,
  warning: `
    <path d="M12 3.6 21 19.4H3L12 3.6Z" ${STROKE}/>
    <path d="M12 9.2v4.3M12 16.6v.1" ${STROKE}/>`,
  lift: `
    <path d="M4 20 20 8M4 8l16 12M7.2 11.2h4.8M5 6.2h3.6M12 17.4h3.4" ${STROKE}/>`,
  thermometer: `
    <path d="M10.4 14.6V5.4a1.6 1.6 0 1 1 3.2 0v9.2a3.4 3.4 0 1 1-3.2 0Z" ${STROKE}/>`,
};

/// One icon as an SVG string. Unknown names fall back to a cloud, because a
/// missing icon should never leave a hole in the HUD.
export function icon(name, size = 20) {
  const paths = PATHS[name] ?? PATHS.cloud;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${paths}</svg>`;
}
