// Visual presets. Each look sets the globe type and the color palette.
// Add a new look here to make it available with --look <name>.

export const LOOKS = {
  // Stylized: dark globe drawn as glowing dots, neon arcs.
  neon: {
    globe: 'dots',
    background: '#010208',
    ocean: '#02050d',
    rim: '#1a4fb8',
    land: '#2c5fa8',
    atmosphere: '#1f5fd6',
    arcStart: '#00e5ff',
    arcEnd: '#ffffff',
    head: '#d8fbff',
    ring: '#00e5ff',
    accent: '#00e5ff',
    bloom: { strength: 1.0, radius: 0.5, threshold: 0.3 },
  },
  // Stylized, warm: same dotted globe in gold and amber.
  aurum: {
    globe: 'dots',
    background: '#07050a',
    ocean: '#07050a',
    rim: '#8a4a14',
    land: '#9c6a2e',
    atmosphere: '#d9782a',
    arcStart: '#ffb347',
    arcEnd: '#fff3d6',
    head: '#fff3d6',
    ring: '#ffb347',
    accent: '#ffb347',
    bloom: { strength: 0.95, radius: 0.5, threshold: 0.3 },
  },
  // Realistic Earth: satellite imagery, city lights at night, clouds.
  earth: {
    globe: 'realistic',
    background: '#000000',
    atmosphere: '#4da6ff',
    arcStart: '#ffcf70',
    arcEnd: '#ffffff',
    head: '#fff6e0',
    ring: '#ffd27a',
    accent: '#ffcf70',
    bloom: { strength: 0.55, radius: 0.45, threshold: 0.8 },
  },
};
