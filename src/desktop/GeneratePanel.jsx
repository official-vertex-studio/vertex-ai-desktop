import React, { useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import Icon from '../components/Icon';
import { chatWithOllama, desktopInvoke, DEFAULT_OLLAMA_URL } from './ollama';
import {
  MODEL_PRESETS, PALETTES, buildTextureAtlas, buildVoxelPrompt, dataUrlToBase64,
  downloadDataUrl, downloadFile, parseVoxelPlan, voxelsToBbmodel, voxelsToMinecraftModel,
} from './generators';

const CODE_LANGS = [
  ['auto', 'Détection auto'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'],
  ['python', 'Python'], ['java', 'Java'], ['rust', 'Rust'], ['cpp', 'C / C++'],
  ['csharp', 'C#'], ['go', 'Go'], ['php', 'PHP'], ['sql', 'SQL'], ['html', 'HTML'],
  ['css', 'CSS'], ['json', 'JSON'], ['yaml', 'YAML'], ['shell', 'Shell'], ['markdown', 'Markdown'],
];
const LANG_EXT = { javascript: 'js', typescript: 'ts', python: 'py', java: 'java', rust: 'rs', cpp: 'cpp', csharp: 'cs', go: 'go', php: 'php', sql: 'sql', html: 'html', css: 'css', json: 'json', yaml: 'yml', shell: 'sh', markdown: 'md', auto: 'txt' };
const IMAGE_SIZES = [['512', '512 × 512'], ['768', '768 × 768'], ['1024', '1024 × 1024'], ['1024x576', '1024 × 576 (paysage)'], ['576x1024', '576 × 1024 (portrait)']];

function extractCode(text) {
  const match = String(text || '').match(/```(?:\w+)?\s*\n?([\s\S]*?)```/);
  return (match ? match[1] : String(text || '')).trim();
}

function slugify(text) {
  return (String(text || 'vertex').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'vertex');
}

export default function GeneratePanel({ models, selectedModel, status, baseUrl, projectRoot, notify }) {
  const [tab, setTab] = useState('code');

  // --- Code ---
  const [codePrompt, setCodePrompt] = useState('');
  const [codeLang, setCodeLang] = useState('auto');
  const [codeOutput, setCodeOutput] = useState('');
  const [codeStreaming, setCodeStreaming] = useState(false);
  const [codeFileName, setCodeFileName] = useState('generated.txt');
  const codeAbort = useRef(false);

  // --- Image ---
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageSize, setImageSize] = useState('1024');
  const [imageSeed, setImageSeed] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageBlob, setImageBlob] = useState(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');

  // --- 3D ---
  const [modelMode, setModelMode] = useState('preset');
  const [presetId, setPresetId] = useState('cube');
  const [paletteId, setPaletteId] = useState('minecraft');
  const [modelPrompt, setModelPrompt] = useState('');
  const [modelName, setModelName] = useState('vertex_model');
  const [modelBusy, setModelBusy] = useState(false);
  const [modelResult, setModelResult] = useState(null); // {voxels,palette,name}
  const [modelTab, setModelTab] = useState('bbmodel');
  const modelAbort = useRef(false);

  const engineReady = status?.online;
  const canChat = engineReady && selectedModel && models.some(m => m.name === selectedModel);

  const generated = useMemo(() => {
    if (!modelResult) return null;
    const texture = buildTextureAtlas(modelResult.palette, { seed: 1337 });
    const safeName = slugify(modelResult.name || modelName);
    const bbmodel = voxelsToBbmodel({ name: modelResult.name || safeName, identifier: safeName, voxels: modelResult.voxels, palette: modelResult.palette, texture });
    const mcModel = voxelsToMinecraftModel({ name: safeName, voxels: modelResult.voxels, palette: modelResult.palette });
    return { texture, bbmodel, mcModel, safeName, bbmodelJson: JSON.stringify(bbmodel, null, 2), mcJson: JSON.stringify(mcModel, null, 2) };
  }, [modelResult, modelName]);

  const previewJson = generated ? (modelTab === 'bbmodel' ? generated.bbmodelJson : generated.mcJson) : '';

  async function generateCode() {
    if (!codePrompt.trim()) return notify('Décris le code à générer.');
    if (!canChat) return notify('Sélectionne un modèle local installé (Model Hub) pour générer du code.');
    setCodeStreaming(true); setCodeOutput(''); codeAbort.current = false;
    const langHint = codeLang === 'auto' ? '' : ` dans ce langage : ${codeLang}`;
    try {
      await chatWithOllama({
        baseUrl: baseUrl || DEFAULT_OLLAMA_URL,
        model: selectedModel,
        messages: [
          { role: 'system', content: `Tu es un générateur de code. Réponds avec le code${langHint} dans un bloc \`\`\` unique, sans explication superflue. Le code doit être complet, propre et prêt à l'emploi.` },
          { role: 'user', content: codePrompt.trim() },
        ],
        onToken: token => { if (!codeAbort.current) setCodeOutput(prev => prev + token); },
      });
      setCodeOutput(prev => extractCode(prev));
    } catch (e) {
      notify(`Génération impossible : ${String(e)}`);
    } finally { setCodeStreaming(false); }
  }

  async function saveCodeToProject() {
    if (!projectRoot) return notify('Ouvre d’abord un projet dans Code Workspace.');
    const name = codeFileName.trim() || 'generated.txt';
    try {
      await desktopInvoke('write_project_file', { root: projectRoot, path: name, content: codeOutput });
      notify(`Fichier « ${name} » enregistré dans le projet.`);
    } catch (e) { notify(String(e)); }
  }

  async function generateImage() {
    if (!imagePrompt.trim()) return notify('Décris l’image à générer.');
    setImageBusy(true); setImageError(''); setImageUrl('');
    try {
      const [w, h] = imageSize.includes('x') ? imageSize.split('x') : [imageSize, imageSize];
      const params = new URLSearchParams({ width: w, height: h, nologo: 'true', model: 'flux' });
      if (imageSeed.trim()) params.set('seed', imageSeed.trim());
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt.trim())}?${params}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Service image indisponible (${res.status}).`);
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) throw new Error('Réponse inattendue du service image.');
      setImageBlob(blob);
      setImageUrl(URL.createObjectURL(blob));
    } catch (e) { setImageError(String(e.message || e)); }
    finally { setImageBusy(false); }
  }

  async function saveImageToProject() {
    if (!projectRoot) return notify('Ouvre d’abord un projet pour enregistrer l’image.');
    if (!imageBlob) return;
    try {
      const buf = await imageBlob.arrayBuffer();
      let binary = ''; const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      await desktopInvoke('write_project_file_base64', { root: projectRoot, path: `generated/${slugify(imagePrompt)}.png`, contentBase64: btoa(binary) });
      notify('Image PNG enregistrée dans generated/ du projet.');
    } catch (e) { notify(String(e)); }
  }

  async function generateModel3D() {
    if (modelMode === 'preset') {
      const preset = MODEL_PRESETS[presetId];
      const { voxels, palette } = preset.build();
      // Applique la palette choisie si elle a assez de couleurs.
      const p = PALETTES[paletteId] || palette;
      const finalPalette = palette.length <= p.length ? palette : p.slice(0, palette.length);
      setModelResult({ name: preset.label, voxels, palette: finalPalette });
      return;
    }
    if (!modelPrompt.trim()) return notify('Décris le modèle 3D à générer.');
    if (!canChat) return notify('Sélectionne un modèle local installé pour la génération IA de modèle.');
    setModelBusy(true); modelAbort.current = false;
    try {
      let full = '';
      await chatWithOllama({
        baseUrl: baseUrl || DEFAULT_OLLAMA_URL,
        model: selectedModel,
        messages: [{ role: 'user', content: buildVoxelPrompt(modelPrompt.trim()) }],
        options: { temperature: 0.4 },
        onToken: t => { if (!modelAbort.current) full += t; },
      });
      const plan = parseVoxelPlan(full);
      setModelResult({ name: modelPrompt.trim().slice(0, 40), ...plan });
    } catch (e) { notify(`Modèle 3D impossible : ${String(e)}`); }
    finally { setModelBusy(false); }
  }

  async function saveModelToProject() {
    if (!projectRoot) return notify('Ouvre d’abord un projet pour exporter le modèle.');
    if (!generated) return;
    const dir = `generated/${generated.safeName}`;
    try {
      await desktopInvoke('write_project_file', { root: projectRoot, path: `${dir}/${generated.safeName}.bbmodel`, content: generated.bbmodelJson });
      await desktopInvoke('write_project_file', { root: projectRoot, path: `${dir}/blockbench_readme.txt`, content: `Modèle voxel généré par Vertex AI.\nOuvre ${generated.safeName}.bbmodel dans Blockbench.\nLa texture ${generated.safeName}_atlas.png est fournie à côté.\n${generated.safeName}_model.json est un modèle Minecraft Java (elements/faces).\n` });
      await desktopInvoke('write_project_file', { root: projectRoot, path: `${dir}/${generated.safeName}_model.json`, content: generated.mcJson });
      await desktopInvoke('write_project_file_base64', { root: projectRoot, path: `${dir}/${generated.safeName}_atlas.png`, contentBase64: dataUrlToBase64(generated.texture.dataUrl) });
      notify('Modèle exporté dans generated/ (bbmodel + PNG + JSON Minecraft).');
    } catch (e) { notify(String(e)); }
  }

  return <section className="desktop-page generate-page">
    <div className="desktop-page-heading">
      <div><div className="desktop-eyebrow">AI GENERATION STUDIO</div><h1>Générer</h1><p>Code, images et modèles 3D — en local avec ton moteur Vertex, ou en ligne pour les images.</p></div>
      <span className="agent-safety"><Icon name="shieldCheck" size={15}/> Génération privée</span>
    </div>
    <div className="generate-tabs">
      {[['code', 'Code', 'code'], ['image', 'Image', 'image'], ['model3d', 'Modèle 3D / Minecraft', 'cube']].map(([id, label, icon]) =>
        <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon name={icon} size={15}/>{label}</button>)}
    </div>

    {tab === 'code' && <div className="generate-card">
      <label>QUE VEUX-TU CRÉER ?</label>
      <textarea className="generate-prompt" value={codePrompt} onChange={e => setCodePrompt(e.target.value)} placeholder="Ex. Une API REST Express avec authentification JWT et base SQLite…" rows={4}/>
      <div className="generate-toolbar">
        <select value={codeLang} onChange={e => setCodeLang(e.target.value)}>{CODE_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        <button className="desktop-primary-btn" onClick={() => void generateCode()} disabled={codeStreaming || !codePrompt.trim()}>
          <Icon name="spark" size={14}/>{codeStreaming ? 'Génération…' : 'Générer le code'}</button>
        {!engineReady && <small className="muted-copy">Moteur local hors ligne — démarre-le dans Runtime.</small>}
        {engineReady && !canChat && <small className="muted-copy">Aucun modèle sélectionné — choisis-en un dans Model Hub.</small>}
      </div>
      {codeOutput !== '' && <div className="generate-result">
        <div className="generate-result-head">
          <span>{codeLang === 'auto' ? 'CODE GÉNÉRÉ' : codeLang.toUpperCase()}</span>
          <div>
            <button className="desktop-secondary-btn" onClick={() => { navigator.clipboard?.writeText(codeOutput); notify('Code copié.'); }}><Icon name="copy" size={13}/> Copier</button>
            <button className="desktop-secondary-btn" onClick={() => downloadFile(`${slugify(codeFileName.replace(/\.[^.]+$/, ''))}.${LANG_EXT[codeLang] || 'txt'}`, codeOutput, 'text/plain')}><Icon name="download" size={13}/> .{LANG_EXT[codeLang] || 'txt'}</button>
          </div>
        </div>
        <div className="generate-code-editor"><CodeMirror value={codeOutput} height="320px" theme={oneDark} editable={false} extensions={[]} basicSetup={{lineNumbers:true,foldGutter:true}}/></div>
        <div className="generate-save-row">
          <input value={codeFileName} onChange={e => setCodeFileName(e.target.value)} placeholder="nom_du_fichier.ext"/>
          <button className="desktop-secondary-btn" onClick={() => void saveCodeToProject()} disabled={!projectRoot}><Icon name="folderCode" size={13}/> {projectRoot ? 'Écrire dans le projet' : 'Ouvre un projet'}</button>
        </div>
      </div>}
    </div>}

    {tab === 'image' && <div className="generate-card">
      <label>DESCRIPTION DE L’IMAGE</label>
      <textarea className="generate-prompt" value={imagePrompt} onChange={e => setImagePrompt(e.target.value)} placeholder="Ex. Un château voxel flottant au coucher du soleil, style Minecraft…" rows={4}/>
      <div className="generate-toolbar">
        <select value={imageSize} onChange={e => setImageSize(e.target.value)}>{IMAGE_SIZES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        <input className="generate-seed" value={imageSeed} onChange={e => setImageSeed(e.target.value)} placeholder="Seed (optionnel)"/>
        <button className="desktop-primary-btn" onClick={() => void generateImage()} disabled={imageBusy || !imagePrompt.trim()}>
          <Icon name="image" size={14}/>{imageBusy ? 'Génération en ligne…' : 'Générer l’image'}</button>
      </div>
      <p className="muted-copy">Les images utilisent le service en ligne gratuit Pollinations (nécessite internet). Aucun modèle local requis.</p>
      {imageError && <p className="generate-error">{imageError}</p>}
      {imageUrl && <div className="generate-result">
        <div className="generate-result-head"><span>APERÇU</span><div>
          <button className="desktop-secondary-btn" onClick={() => imageBlob && downloadFile(`${slugify(imagePrompt)}.png`, imageBlob, 'image/png')}><Icon name="download" size={13}/> PNG</button>
          <button className="desktop-secondary-btn" onClick={() => void saveImageToProject()} disabled={!projectRoot}><Icon name="folderCode" size={13}/> Projet</button>
        </div></div>
        <div className="generate-image-preview"><img src={imageUrl} alt={imagePrompt}/></div>
      </div>}
    </div>}

    {tab === 'model3d' && <div className="generate-card">
      <label>TYPE DE MODÈLE</label>
      <div className="generate-toolbar">
        <div className="generate-segmented">
          <button className={modelMode === 'preset' ? 'active' : ''} onClick={() => setModelMode('preset')}>Preset voxel</button>
          <button className={modelMode === 'ia' ? 'active' : ''} onClick={() => setModelMode('ia')}>IA (modèle local)</button>
        </div>
        {modelMode === 'preset' && <>
          <select value={presetId} onChange={e => setPresetId(e.target.value)}>{Object.entries(MODEL_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select>
          <select value={paletteId} onChange={e => setPaletteId(e.target.value)}>{Object.keys(PALETTES).map(id => <option key={id} value={id}>Palette {id}</option>)}</select>
        </>}
      </div>
      {modelMode === 'ia' && <>
        <textarea className="generate-prompt" value={modelPrompt} onChange={e => setModelPrompt(e.target.value)} placeholder="Ex. Une épée en bois et pierre, ou une petite maison avec toit…" rows={3}/>
        {!canChat && <p className="muted-copy">Aucun modèle local sélectionné — choisis-en un dans Model Hub.</p>}
      </>}
      <div className="generate-toolbar">
        <input className="generate-seed" value={modelName} onChange={e => setModelName(e.target.value)} placeholder="nom_du_modele"/>
        <button className="desktop-primary-btn" onClick={() => void generateModel3D()} disabled={modelBusy || (modelMode === 'ia' && (!modelPrompt.trim() || !canChat))}>
          <Icon name="cube" size={14}/>{modelBusy ? 'Génération IA…' : 'Générer le modèle'}</button>
      </div>
      {modelResult && generated && <div className="generate-result">
        <div className="generate-result-head">
          <span>{modelResult.voxels.length ?? Object.keys(modelResult.voxels).length} voxels · {modelResult.palette.length} couleurs</span>
          <div>
            <button className="desktop-secondary-btn" onClick={() => downloadDataUrl(`${generated.safeName}_atlas.png`, generated.texture.dataUrl)}><Icon name="download" size={13}/> Texture PNG</button>
            <button className="desktop-secondary-btn" onClick={() => downloadFile(`${generated.safeName}.bbmodel`, generated.bbmodelJson, 'application/json')}><Icon name="download" size={13}/> .bbmodel</button>
            <button className="desktop-secondary-btn" onClick={() => downloadFile(`${generated.safeName}_model.json`, generated.mcJson, 'application/json')}><Icon name="download" size={13}/> Minecraft JSON</button>
            <button className="desktop-primary-btn" onClick={() => void saveModelToProject()} disabled={!projectRoot}><Icon name="folderCode" size={13}/> Exporter au projet</button>
          </div>
        </div>
        <div className="model3d-preview">
          <div className="model3d-texture"><img src={generated.texture.dataUrl} alt="atlas"/><small>Atlas {generated.texture.width}×{generated.texture.height}px</small></div>
          <div className="model3d-json">
            <div className="generate-segmented">
              <button className={modelTab === 'bbmodel' ? 'active' : ''} onClick={() => setModelTab('bbmodel')}>Blockbench (.bbmodel)</button>
              <button className={modelTab === 'mc' ? 'active' : ''} onClick={() => setModelTab('mc')}>Minecraft (elements/faces)</button>
            </div>
            <pre className="generate-json-view">{previewJson.slice(0, 20000)}{previewJson.length > 20000 ? '\n… tronqué …' : ''}</pre>
          </div>
        </div>
      </div>}
    </div>}
  </section>;
}
