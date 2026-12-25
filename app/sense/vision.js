// Pose and hands with MediaPipe. Runs as a worker; in a browser where that fails, the page loads it and calls Vision.load.
// Everything comes from our own server (/vision/, installed by tools/get_vision.py). Nothing from another site.
'use strict';
(() => {
  // MediaPipe must never talk to anyone else. This holds even if a later version tries to.
  const ours = url => new URL(url, self.location.href).origin === self.location.origin;
  if (typeof document === 'undefined') {
    const real = self.fetch;
    self.fetch = (u, o) => ours(u?.url || u) ? real(u, o) : Promise.reject(new Error('Not allowed.'));
  }
  async function load() {
    const M = await import('/vision/vision_bundle.mjs');
    const files = { wasmLoaderPath: '/vision/vision_wasm_internal.js', wasmBinaryPath: '/vision/vision_wasm_internal.wasm' };
    const made = {};
    const make = {
      pose: () => M.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 }),
      hands: () => M.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vision/hand_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2 }),
    };
    return {
      // picture: an ImageBitmap or a <video>. want: ['pose', 'hands']. Only plain lists come back.
      async detect(picture, t, want) {
        const out = {};
        for (const task of want) {
          const model = await (made[task] ??= make[task]());
          const r = model.detectForVideo(picture, t);
          if (task === 'pose') { out.pose = r.landmarks[0] || null; r.close?.(); }
          else out.hands = { marks: r.landmarks, handedness: r.handedness || r.handednesses };
        }
        return out;
      },
      close() { for (const m of Object.values(made)) m.then(x => x.close(), () => {}); },
    };
  }
  if (typeof document !== 'undefined') { window.Vision = { load }; return; }
  let vision;
  self.onmessage = async e => {
    const { bitmap, t, want } = e.data;
    try {
      vision ??= load();
      const began = performance.now(), out = await (await vision).detect(bitmap, t, want);
      self.postMessage({ ...out, t, ms: performance.now() - began });
    } catch (err) { self.postMessage({ error: String(err?.message || err).slice(0, 200), t }); }
    finally { bitmap.close(); }
  };
})();
