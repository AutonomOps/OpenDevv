/**
 * extras/studio3d/snippets.ts
 *
 * Code to use an asset elsewhere: a plain HTML embed (script tags + canvas), a React component, three.js with the
 * exported GLB (GLTFLoader + AnimationMixer), and Swift for the USDZ export (SceneKit, RealityKit, AR Quick Look).
 */
import type { Asset } from './catalog';

const KIT_FILES: Record<string, string[]> = {
  robots: ['explainer-gl.js', 'opendevv-gl-motion.js', 'opendevv-gl-robots.js'],
  utility: ['explainer-gl.js', 'opendevv-gl-motion.js', 'opendevv-gl-stage.js', 'opendevv-gl-utility.js'],
  glossy: ['explainer-gl.js', 'opendevv-gl-glossy.js'],
  tool: ['explainer-gl.js', 'opendevv-gl-stage.js', 'opendevv-gl-tools.js', 'opendevv-gl-tools-b.js'],
  mcp: ['explainer-gl.js', 'opendevv-gl-stage.js', '../logos/logos.js', 'opendevv-gl-mcp.js'],
  import: [],
};

export interface Snippet { id: string; label: string; lang: string; code: string; note: string }

export function snippetsFor(a: Asset, o: { state: string; base?: string }): Snippet[] {
  const base = (o.base || 'assets/3d/').replace(/\/?$/, '/');
  const files = KIT_FILES[a.kit] || [];
  const tags = files.map((f) => `<script src="${base}${f}"></script>`).join('\n');
  const slug = a.id;
  const state = a.kit === 'robots' ? o.state || 'running' : 'idle';
  const out: Snippet[] = [];
  if (files.length) {
    out.push({
      id: 'embed', label: 'HTML embed', lang: 'html', note: 'Copy assets/3d next to your page and serve the built vendor folder at /vendor/.',
      code: `${tags}
<canvas id="${slug}" style="width:240px;height:240px" aria-label="${a.name}"></canvas>
<script>
  // ${a.name} (${a.code}): ${a.emotion}
  X3G.onReady(function () {
    var canvas = document.getElementById('${slug}');
    var view = X3G.view('${slug}', { state: '${state}' });
    var start = performance.now(), take = ${a.dur.toFixed(1)};
    function frame(now) {
      var t = (now - start) / 1000;
      X3G.render(view, canvas, t, (t % take) / take);  // t = seconds, p = progress of the take (0..1)
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
</script>`,
    });
    out.push({
      id: 'react', label: 'React', lang: 'tsx', note: 'Same script tags in index.html; the component draws one frame per animation frame and cleans up.',
      code: `import { useEffect, useRef } from 'react';

declare global { interface Window { X3G: any } }

/** ${a.name}: ${a.emotion}. */
export function ${a.name.replace(/[^A-Za-z0-9]/g, '') || 'Asset'}({ size = 240, state = '${state}' }: { size?: number; state?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0, view: any = null, alive = true;
    window.X3G.onReady(() => {
      if (!alive || !ref.current) return;
      view = window.X3G.view('${slug}', { state });
      const start = performance.now(), take = ${a.dur.toFixed(1)};
      const frame = (now: number) => {
        const t = (now - start) / 1000;
        window.X3G.render(view, ref.current!, t, (t % take) / take);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => { alive = false; cancelAnimationFrame(raf); if (view) view.dispose(); };
  }, [state]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-label="${a.name}" />;
}`,
    });
    out.push({
      id: 'opendevv', label: 'OpenDevv page', lang: 'html', note: 'Inside OpenDevv and its Extras pages the mascot component is already loaded.',
      code: `<x-import component-from-global-scope="OpenDevvMascot" obj="${slug}"${a.kit === 'robots' ? ` state="${state}"` : ''} play="{{ true }}" hint-size="120px,120px" style="width:120px;height:120px;display:block"></x-import>`,
    });
  }
  out.push({
    id: 'three', label: 'three.js + GLB', lang: 'js', note: 'Export "GLB with clip" to get the animation; plain GLB is the rest pose.',
    code: `import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const mixer = { current: null };
new GLTFLoader().load('${slug}.glb', (gltf) => {
  scene.add(gltf.scene);                       // ${a.name}, metres, Y up
  if (gltf.animations.length) {
    mixer.current = new THREE.AnimationMixer(gltf.scene);
    mixer.current.clipAction(gltf.animations[0]).play();
  }
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  mixer.current?.update(clock.getDelta());
  renderer.render(scene, camera);
});`,
  });
  out.push({
    id: 'swift', label: 'Swift (USDZ)', lang: 'swift', note: 'Export USDZ first. The USDZ holds geometry and materials (no animation). Reality Converter or usdzconvert can also turn the GLB into USDZ.',
    code: `import SceneKit
import RealityKit

// SceneKit
let url = Bundle.main.url(forResource: "${slug}", withExtension: "usdz")!
let scene = try SCNScene(url: url)
sceneView.scene = scene
sceneView.autoenablesDefaultLighting = true

// RealityKit (iOS 15+ / visionOS)
let entity = try await Entity(contentsOf: url)
anchor.addChild(entity)

// AR Quick Look on the web: <a rel="ar" href="${slug}.usdz"><img src="${slug}.png" alt="${a.name}"></a>`,
  });
  return out;
}
