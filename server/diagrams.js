function xml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shingles(color, y1, y2, step = 22) {
  let paths = '';
  for (let y = y1; y <= y2; y += step) {
    paths += `<path d="M140 ${y} H1060" stroke="${color}" stroke-width="3" opacity="0.55"/>`;
  }
  return paths;
}

const SCENES = {
  clean: `
    <rect width="1200" height="900" fill="#c5dbe6"/>
    <circle cx="980" cy="140" r="58" fill="#f4e2b6"/>
    <rect y="620" width="1200" height="280" fill="#d5e4c8"/>
    <polygon points="160,470 600,210 1040,470" fill="#8d4b32"/>
    ${shingles('#6e3824', 300, 450, 26)}
    <polygon points="160,470 600,210 1040,470" fill="none" stroke="#5c2e1c" stroke-width="6"/>
    <rect x="470" y="520" width="260" height="180" fill="#f3efe4"/>
    <rect x="560" y="390" width="54" height="90" fill="#6d5a4c"/>
    <circle cx="220" cy="560" r="70" fill="#2f6b45"/>
    <rect x="206" y="560" width="28" height="90" fill="#6b4a32"/>
  `,
  limb: `
    <rect width="1200" height="900" fill="#d5e3ea"/>
    <rect y="640" width="1200" height="260" fill="#c9d7b4"/>
    <polygon points="180,500 620,250 1080,500" fill="#7e5840"/>
    ${shingles('#62402d', 330, 480, 28)}
    <polygon points="180,500 620,250 1080,500" fill="none" stroke="#4e3224" stroke-width="6"/>
    <path d="M40 180 C 220 80, 380 240, 700 210 C 860 196, 980 280, 1120 240" fill="none" stroke="#3d4f32" stroke-width="28" stroke-linecap="round"/>
    <path d="M420 200 C 480 120, 560 150, 600 90" fill="none" stroke="#3d4f32" stroke-width="16" stroke-linecap="round"/>
    <circle cx="250" cy="150" r="46" fill="#2f6b45"/>
    <circle cx="430" cy="120" r="38" fill="#3e7d52"/>
    <circle cx="690" cy="150" r="52" fill="#2a613c"/>
    <circle cx="980" cy="200" r="40" fill="#3e7d52"/>
    <circle cx="600" cy="70" r="28" fill="#2f6b45"/>
  `,
  gutter: `
    <rect width="1200" height="900" fill="#d7e4ee"/>
    <polygon points="0,260 1200,180 1200,360 0,420" fill="#8d4b32"/>
    ${shingles('#6e3824', 220, 340, 24)}
    <rect x="40" y="390" width="1120" height="70" rx="8" fill="#8a9094"/>
    <rect x="70" y="408" width="1040" height="36" rx="6" fill="#5f6a62"/>
    <ellipse cx="180" cy="426" rx="36" ry="14" fill="#6a8a3d"/>
    <ellipse cx="260" cy="422" rx="28" ry="12" fill="#c2a15a"/>
    <ellipse cx="340" cy="428" rx="40" ry="13" fill="#7d9a48"/>
    <ellipse cx="460" cy="420" rx="30" ry="12" fill="#b08948"/>
    <ellipse cx="560" cy="430" rx="44" ry="14" fill="#68843a"/>
    <ellipse cx="700" cy="422" rx="36" ry="12" fill="#d1b36a"/>
    <ellipse cx="820" cy="428" rx="32" ry="13" fill="#6f8f40"/>
    <ellipse cx="960" cy="420" rx="40" ry="12" fill="#a8843e"/>
    <rect x="150" y="460" width="28" height="120" fill="#8a9094"/>
  `,
  boot: `
    <rect width="1200" height="900" fill="#e4d3c4"/>
    ${shingles('#b08968', 80, 820, 70)}
    <rect x="430" y="80" width="220" height="640" fill="#6a6f73"/>
    <polygon points="390,250 640,250 700,430 330,430" fill="#2f3438"/>
    <rect x="500" y="250" width="80" height="420" fill="#8d9498"/>
    <circle cx="540" cy="230" r="46" fill="#9aa1a6"/>
  `,
  bootcracked: `
    <rect width="1200" height="900" fill="#e7d2c2"/>
    ${shingles('#b08968', 80, 820, 70)}
    <rect x="430" y="80" width="220" height="640" fill="#6a6f73"/>
    <polygon points="390,250 640,250 700,430 330,430" fill="#2f3438"/>
    <path d="M400 300 C 470 360, 520 340, 610 420" fill="none" stroke="#1b1b1b" stroke-width="8"/>
    <rect x="500" y="250" width="80" height="420" fill="#8d9498"/>
    <circle cx="540" cy="230" r="46" fill="#9aa1a6"/>
  `,
  worn: `
    <rect width="1200" height="900" fill="#d9c3ae"/>
    <g>
      ${Array.from({ length: 8 }, (_, row) => {
        const y = 40 + row * 108;
        return Array.from({ length: 6 }, (_, col) => {
          const x = 30 + col * 196 + (row % 2) * 40;
          const bald = (row + col) % 3 === 0;
          return `<path d="M${x} ${y + 70} L${x + 20} ${y} H${x + 170} L${x + 190} ${y + 70} Z" fill="${bald ? '#6d5846' : '#8d4b32'}" stroke="#5c2e1c" stroke-width="3"/>`;
        }).join('');
      }).join('')}
    </g>
    <path d="M70 210 L120 150 L150 230" fill="#a86a48" stroke="#3d2418" stroke-width="3"/>
  `,
};

export function fieldDiagram({ scene, title, place }) {
  const art = SCENES[scene] || SCENES.clean;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  ${art}
  <rect x="48" y="748" width="1104" height="112" rx="18" fill="#1b332b"/>
  <text x="80" y="798" fill="#f4f7f2" font-family="Georgia, serif" font-size="36">${xml(title)}</text>
  <text x="80" y="834" fill="#e7b298" font-family="Georgia, serif" font-size="22">Field diagram · ${xml(place)} · not a photograph</text>
</svg>`;
}
