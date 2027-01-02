// Looks for ground that flickers: grass through pavement, pavement through road. Needs Playwright and `npx vite preview --port 4173`.
//    node tools/check-ground.cjs [city ...]
// It hides everything but the ground and draws it twice, once as in the game and once with the layers ten times further apart, where nothing can poke through. The two should match.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), cities = process.argv.length > 2 ? process.argv.slice(2) : ['dc', 'sf', 'seattle', 'newyork', 'amsterdam']; let bad = 0;
  for (const c of cities) {
    const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); await page.goto(`http://localhost:4173/?bot&fixed&go&still&city=${c}&q=0`); await page.waitForFunction(() => window.sim, null, { timeout: 120000 });
    const out = await page.evaluate(async () => {
      const { scene, renderer, camera } = three, gl = renderer.getContext(), W = 640, H = 400, out = [], spots = []; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 300));
      const ground = new Set(city.group.children.filter((m) => m.material?.customProgramCacheKey?.() === 'ground')); scene.traverse((m) => { if ((m.isMesh || m.isPoints) && !ground.has(m)) m.visible = false; });
      const m = [...ground][0].material, was = m.onBeforeCompile; m.onBeforeCompile = (s) => { was(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = vec3(float(int(vKind + .5)) / 7.);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'layers'; m.needsUpdate = true; // plain colours, one to a layer
      for (const s of city.plan.starts) for (let k = 0; k < 4; k++) { const roads = city.roadsIn(s[2] + k * 40, s[3] + k * 25); if (roads.length) { const r = roads[(k * 7) % roads.length]; spots.push([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[4]]); } }
      renderer.setPixelRatio(1); renderer.setSize(W, H, false); const a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4);
      const shot = (gap, to) => { groundGap.value = gap; renderer.render(scene, camera); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, to); };
      for (const d of [.1, .2, .4, .8, 1.5, 3, 8, 25, 80, 200]) for (const [x, z, w] of spots) for (const yaw of [.4, 2.5]) {
        const px = x + w * .5, pz = z + w * .3, y = city.ground ? city.ground(px, pz) : 0, far = d * 2.9 + .1; camera.near = Math.max(.008, d * .12); camera.far = Math.min(city.plan.far, Math.max(420, d * 75)); camera.aspect = W / H; camera.position.set(px + Math.sin(yaw) * far, 0, pz + Math.cos(yaw) * far);
        camera.position.y = (city.ground ? Math.max(y, city.ground(camera.position.x, camera.position.z)) : 0) + d * 1.6; camera.lookAt(px, y + d * .5, pz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        for (const [name, gap] of [['game', 8e-4], ['a third of the gap', 2.7e-4]]) { shot(8e-3, b); shot(gap, a); let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; const o = out.find((q) => q.d === d && q.name === name) ?? (out.push({ d, name, worst: 0, at: '' }), out.at(-1)); if (n > o.worst) { o.worst = n; o.at = `${px | 0},${pz | 0}`; } }
      }
      return out;
    });
    const line = (name) => out.filter((o) => o.name === name).map((o) => `${o.d} m: ${(o.worst / 2560).toFixed(2)}%`).join('  '); console.log(`${c}\n  worst frame in the game        ${line('game')}\n  with a third of the gap        ${line('a third of the gap')}`); bad += out.filter((o) => o.name === 'game' && o.worst > 2560).length; await page.close();
  }
  await browser.close(); if (bad) { console.log(`${bad} sizes with more than 1% of the picture wrong`); process.exit(1); }
})();
