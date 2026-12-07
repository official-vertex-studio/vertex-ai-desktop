// Générateurs locaux pour Vertex AI Desktop : textures PNG, modèles
// Blockbench (.bbmodel) et modèles Minecraft (Java Edition, format elements/faces).
// Aucune dépendance externe : tout est calculé côté client, hors ligne.

export const GRID_SIZE = 16;
export const TEX_CELL = 16;

export const PALETTES = {
  minecraft: ['#7c6a4f', '#8a7a5c', '#6b5b45', '#9a8a68', '#5d4f3c', '#a3906f', '#4f7a3a', '#3e622c', '#c9b98a', '#8f2f2f', '#2f4f8f', '#d8d8d8'],
  neon: ['#0af0ff', '#ff2bd6', '#b6ff0a', '#7a5cff', '#ff9d00', '#00ff9d'],
  pastel: ['#ffd6e8', '#c8f7dc', '#bde0fe', '#fff3b0', '#e7c6ff', '#ffc8a2'],
  mono: ['#111111', '#333333', '#555555', '#777777', '#999999', '#bbbbbb', '#dddddd', '#ffffff'],
};

export const MODEL_PRESETS = {
  cube: {
    label: 'Cube 4×4×4',
    build() {
      const voxels = [];
      for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) voxels.push([x + 6, y + 6, z + 6, (x + y + z) % 2]);
      return { voxels, palette: PALETTES.minecraft.slice(0, 2) };
    },
  },
  cross: {
    label: 'Croix / plante',
    build() {
      const voxels = [];
      for (let i = 2; i <= 13; i++) {
        voxels.push([i, i, 8, 0], [i, i + 1, 8, 0], [8, i, i, 1], [8, i + 1, i, 1]);
      }
      voxels.push([8, 1, 8, 2], [7, 1, 8, 2], [9, 1, 8, 2], [8, 1, 7, 2], [8, 1, 9, 2]);
      return { voxels, palette: ['#3e8e41', '#4caf50', '#6d4c41'] };
    },
  },
  stairs: {
    label: 'Escalier',
    build() {
      const voxels = [];
      for (let s = 0; s < 4; s++) {
        for (let x = 4; x < 4 + (4 - s); x++) for (let z = 4; z < 12; z++) for (let y = 4 + s * 2; y < 6 + s * 2; y++) voxels.push([x, y, z, s % 3]);
      }
      return { voxels, palette: PALETTES.minecraft.slice(0, 3) };
    },
  },
  tower: {
    label: 'Tour / colonne',
    build() {
      const voxels = [];
      for (let y = 2; y < 14; y++) {
        const r = y < 4 ? 3 : 2;
        const cx = 8, cz = 8;
        for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) {
          if (Math.abs(x - cx) === r || Math.abs(z - cz) === r || y % 4 === 0) voxels.push([x, y, z, (x + z + y) % 4]);
        }
      }
      for (let x = 5; x <= 11; x++) for (let z = 5; z <= 11; z++) voxels.push([x, 14, z, 4]);
      return { voxels, palette: PALETTES.minecraft.slice(0, 5) };
    },
  },
  tree: {
    label: 'Arbre',
    build() {
      const voxels = [];
      for (let y = 3; y < 10; y++) voxels.push([8, y, 8, 1]);
      for (let x = 5; x <= 11; x++) for (let z = 5; z <= 11; z++) for (let y = 9; y <= 12; y++) {
        const dx = x - 8, dz = z - 8, dy = y - 10;
        if (dx * dx + dz * dz + dy * dy <= 10) voxels.push([x, y, z, 0]);
      }
      voxels.push([8, 13, 8, 0]);
      return { voxels, palette: ['#4caf50', '#6d4c41'] };
    },
  },
  chair: {
    label: 'Chaise',
    build() {
      const voxels = [];
      for (let x = 5; x <= 10; x++) for (let z = 5; z <= 9; z++) voxels.push([x, 5, z, 0]);
      for (let x = 5; x <= 10; x++) for (let z = 5; z <= 9; z++) voxels.push([x, 6, z, 1]);
      for (const [x, z] of [[5, 5], [10, 5], [5, 9], [10, 9]]) for (let y = 3; y <= 5; y++) voxels.push([x, y, z, 2]);
      for (let x = 5; x <= 10; x++) for (let y = 7; y <= 11; y++) voxels.push([x, y, 9, 0]);
      for (const x of [5, 10]) for (let y = 7; y <= 11; y++) voxels.push([x, y, 8, 1]);
      return { voxels, palette: ['#a9743c', '#8a5a2e', '#5d4037'] };
    },
  },
};

function hash01(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

// Génère un atlas de texture : une cellule 16x16 par couleur de palette,
// avec bruit déterministe pour un rendu "pixel art".
export function buildTextureAtlas(palette, { seed = 1337, cell = TEX_CELL } = {}) {
  const cols = Math.max(1, Math.ceil(Math.sqrt(palette.length)));
  const rows = Math.ceil(palette.length / cols);
  const width = cols * cell, height = rows * cell;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;
  for (let i = 0; i < palette.length; i++) {
    const [r, g, b] = hexToRgb(palette[i]);
    const ox = (i % cols) * cell, oy = Math.floor(i / cols) * cell;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const n = (hash01(x + ox, y + oy, seed) - 0.5) * 34;
      const edge = x === 0 || y === 0 ? -14 : 0;
      const idx = ((oy + y) * width + ox + x) * 4;
      data[idx] = Math.max(0, Math.min(255, r + n + edge));
      data[idx + 1] = Math.max(0, Math.min(255, g + n + edge));
      data[idx + 2] = Math.max(0, Math.min(255, b + n + edge));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width, height, cols, rows, cell,
    uvFor(index) {
      const cx = index % cols, cy = Math.floor(index / cols);
      // Minecraft/Blockbench : origine en bas à gauche pour les UV de faces.
      return [cx * cell, (rows - 1 - cy) * cell, (cx + 1) * cell, (rows - cy) * cell];
    },
  };
}

// Normalise une liste de voxels [x,y,z,paletteIndex] et retourne un Set indexé.
export function normalizeVoxels(rawVoxels, paletteSize) {
  const set = new Map();
  for (const v of rawVoxels || []) {
    if (!Array.isArray(v) || v.length < 3) continue;
    const x = Math.round(Number(v[0])), y = Math.round(Number(v[1])), z = Math.round(Number(v[2]));
    const p = Math.max(0, Math.min((paletteSize || 1) - 1, Math.round(Number(v[3] || 0))));
    if (![x, y, z, p].every(Number.isFinite)) continue;
    if (x < 0 || y < 0 || z < 0 || x >= GRID_SIZE || y >= GRID_SIZE || z >= GRID_SIZE) continue;
    set.set(`${x},${y},${z}`, p);
  }
  return set;
}

const key = (x, y, z) => `${x},${y},${z}`;
const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], name: 'east' },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], name: 'west' },
  { dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], name: 'up' },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], name: 'down' },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], name: 'south' },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], name: 'north' },
];

// Construit la liste des faces exposées de chaque voxel (culling des faces
// internes) avec leurs coordonnées UV dans l'atlas.
export function exposedVoxelFaces(voxels) {
  const out = [];
  for (const [k, p] of voxels) {
    const [x, y, z] = k.split(',').map(Number);
    for (const face of FACES) {
      const nx = x + face.dir[0], ny = y + face.dir[1], nz = z + face.dir[2];
      if (voxels.has(key(nx, ny, nz))) continue;
      out.push({ x, y, z, p, face: face.name, uv: null });
    }
  }
  return out;
}

// Regroupe les faces exposées en éléments cuboïdes pour le format Minecraft.
// Version simple : un élément par voxel avec uniquement ses faces exposées.
export function voxelsToMinecraftModel({ name = 'vertex_model', voxels, palette, textureName = 'vertex_atlas' }) {
  const atlas = { width: 0, height: 0 };
  const cols = Math.max(1, Math.ceil(Math.sqrt(palette.length)));
  const rows = Math.ceil(palette.length / cols);
  atlas.width = cols * TEX_CELL; atlas.height = rows * TEX_CELL;
  const uvFor = (i) => { const cx = i % cols, cy = Math.floor(i / cols); return [cx * TEX_CELL, (rows - 1 - cy) * TEX_CELL, (cx + 1) * TEX_CELL, (rows - cy) * TEX_CELL]; };
  const elements = [];
  const set = normalizeVoxels(voxels, palette.length);
  const exposed = exposedVoxelFaces(set);
  const byVoxel = new Map();
  for (const f of exposed) {
    const k = key(f.x, f.y, f.z);
    if (!byVoxel.has(k)) byVoxel.set(k, { x: f.x, y: f.y, z: f.z, p: f.p, faces: {} });
    byVoxel.get(k).faces[f.face] = f;
  }
  for (const el of byVoxel.values()) {
    const uv = uvFor(el.p);
    const faces = {};
    for (const [fname, f] of Object.entries(el.faces)) {
      faces[fname] = { uv, texture: '#atlas' };
    }
    elements.push({ from: [el.x, el.y, el.z], to: [el.x + 1, el.y + 1, el.z + 1], faces });
  }
  return {
    credit: 'Généré par Vertex AI',
    texture_size: [atlas.width, atlas.height],
    textures: { particle: `vertex:${textureName}`, atlas: `vertex:${textureName}` },
    elements,
  };
}

// Convertit les voxels en document Blockbench (.bbmodel).
export function voxelsToBbmodel({ name = 'VertexModel', identifier = 'vertex_model', voxels, palette, texture }) {
  const set = normalizeVoxels(voxels, palette.length);
  const elements = [];
  const outliner = [];
  let n = 0;
  const byVoxel = new Map();
  for (const f of exposedVoxelFaces(set)) {
    const k = key(f.x, f.y, f.z);
    if (!byVoxel.has(k)) byVoxel.set(k, { x: f.x, y: f.y, z: f.z, p: f.p, faces: {} });
    byVoxel.get(k).faces[f.face] = f;
  }
  for (const el of byVoxel.values()) {
    const uuid = `vertex-voxel-${n++}`;
    const uv = texture.uvFor(el.p);
    const faces = {};
    for (const fname of Object.keys(el.faces)) {
      faces[fname] = { uv, texture: 0 };
    }
    elements.push({
      name: `voxel_${el.x}_${el.y}_${el.z}`,
      box_uv: false,
      rescale: false,
      locked: false,
      light_emission: 0,
      render_order: 'default',
      allow_mirror_modeling: true,
      from: [el.x, el.y, el.z],
      to: [el.x + 1, el.y + 1, el.z + 1],
      rotation: [0, 0, 0],
      origin: [el.x + 0.5, el.y + 0.5, el.z + 0.5],
      faces,
      uuid,
      type: 'cube',
    });
    outliner.push(uuid);
  }
  return {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false },
    name,
    id: identifier,
    model_identifier: identifier,
    visible_box: [1, 1, 0],
    variable_placeholders: '',
    variable_placeholder_buttons: [],
    resolution: { width: texture.width, height: texture.height },
    elements,
    groups: [],
    outliner,
    textures: [{
      path: `${identifier}_atlas.png`,
      name: 'atlas',
      folder: '',
      namespace: 'vertex',
      id: '0',
      width: texture.width,
      height: texture.height,
      uv_width: texture.width,
      uv_height: texture.height,
      particle: true,
      use_as_default: true,
      layers_enabled: false,
      sync_to_project: '',
      render_mode: 'default',
    }],
    animations: [],
  };
}

// Analyse la réponse d'un modèle local pour en extraire un plan voxel.
export function parseVoxelPlan(text, paletteSize = 8) {
  const cleaned = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Le modèle n’a pas renvoyé de JSON exploitable.');
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  let palette = Array.isArray(parsed.palette) ? parsed.palette.filter(p => typeof p === 'string' && /^#?[0-9a-fA-F]{3,8}$/.test(p)).map(p => p.startsWith('#') ? p : `#${p}`) : [];
  if (!palette.length) palette = PALETTES.minecraft.slice(0, paletteSize || 8);
  const raw = Array.isArray(parsed.voxels) ? parsed.voxels : (Array.isArray(parsed.blocks) ? parsed.blocks : []);
  const voxels = normalizeVoxels(raw.map(v => Array.isArray(v) ? [v[0], v[1], v[2], Number(v[3] || 0) % palette.length] : null).filter(Boolean), palette.length);
  if (!voxels.size) throw new Error('Aucun voxel valide dans la réponse du modèle.');
  return { voxels: [...voxels.entries()].map(([k, p]) => [...k.split(',').map(Number), p]), palette };
}

export function buildVoxelPrompt(userPrompt) {
  return [
    'Tu es un générateur de modèles voxel pour Minecraft / Blockbench.',
    'Réponds UNIQUEMENT avec un objet JSON, sans markdown, au format :',
    '{"palette":["#rrggbb",...],"voxels":[[x,y,z,indexCouleur],...]}',
    `La grille fait ${GRID_SIZE}×${GRID_SIZE}×${GRID_SIZE} (x,y,z de 0 à ${GRID_SIZE - 1}, y vers le haut).`,
    'indexCouleur est un entier 0..palette.length-1. Vise un modèle compact (idéalement moins de 800 voxels),',
    'rempli et reconnaissable. La palette doit contenir 2 à 8 couleurs hexadécimales.',
    `Demande de l’utilisateur : ${userPrompt}`,
  ].join('\n');
}

export function dataUrlToBase64(dataUrl) {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export function downloadFile(name, content, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadDataUrl(name, dataUrl) {
  const [header, b64] = String(dataUrl).split(',');
  const mime = /data:([^;]+)/.exec(header)?.[1] || 'image/png';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  downloadFile(name, new Blob([bytes], { type: mime }), mime);
}
