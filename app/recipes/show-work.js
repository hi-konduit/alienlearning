// Recipe: for anything you can point a camera at (a drawing, a knot, soldering, cooking). Keep pictures to compare,
// and ask the AI to look when you want. run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const W = live.w, H = live.h;
    let frame = null, shots = [], note = 'Show me your work, then press a button.', busy = false, seen = '';
    live.on('camera.pixels', e => { frame = e; });
    function keep() {
      if (!frame) { note = 'No picture yet. Is the camera on?'; return; }
      const c = new OffscreenCanvas(frame.w, frame.h);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(frame.data), frame.w, frame.h), 0, 0);
      shots = [...shots, c].slice(-2);
      note = shots.length > 1 ? 'Compare your two pictures. What changed?' : 'Kept! Work some more, then keep another.';
      live.step(0, 'done'); live.step(1, 'now');
    }
    async function look() {
      if (busy) return;
      busy = true; note = 'Looking…';
      try {
        const r = await live.look('Look at the learner’s work. What can you see, and what one thing would make it better?');
        seen = r.see || ''; note = r.say || r.see;
        live.step(2, 'done');
      } catch (x) {
        note = `${x.message} You can still keep pictures and compare them yourself.`;
      }
      busy = false;
    }
    live.button('Keep a picture', keep);
    live.button('Ask Alien to look', look);
    live.button('Finish', () => live.finish(seen ? `The last thing I saw: ${seen}` : `You kept ${shots.length} picture${shots.length === 1 ? '' : 's'} to compare. I did not judge your work.`));

    function lines(text, g, wide) {
      const out = [''];
      for (const w of String(text).split(' ')) {
        const tried = out.at(-1) ? `${out.at(-1)} ${w}` : w;
        if (g.measureText(tried).width > wide && out.at(-1)) out.push(w); else out[out.length - 1] = tried;
      }
      return out.slice(0, 3);
    }
    live.draw(g => {
      shots.forEach((c, i) => {
        const w = 240, h = w * c.height / c.width, x = W - w - 12, y = 12 + i * (h + 12);
        g.drawImage(c, x, y, w, h); g.strokeStyle = '#6ce600'; g.lineWidth = 4; g.strokeRect(x, y, w, h);
      });
      g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const all = lines(note, g, W - 60);
      g.fillStyle = 'rgba(10,33,0,.85)'; g.fillRect(0, H - 24 - all.length * 36, W, 24 + all.length * 36);
      g.fillStyle = '#fff'; all.forEach((l, i) => g.fillText(l, W / 2, H + 6 - (all.length - i) * 36));
    });
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'show-work', title: 'Show me your work', blurb: 'A drawing, a knot, a circuit, a cake: keep pictures and ask me to look.', match: /draw|paint|knot|solder|cook|bak|craft|sew|knit|plant|handwrit|calligraph|origami|model/i,
    plan: {
      title: 'Show me your work', why: 'The camera shows your work, so you can compare and I can look when you ask.',
      needs: [{ kind: 'camera', streams: { 'camera.pixels': {} }, why: 'to see what you are making', must: true }],
      backdrop: 'camera', libs: [],
      setup: 'Point the camera at your work, straight on, with good light and no glare.',
      safety: 'Put hot or sharp tools down safely before you touch the computer.',
      steps: [
        { title: 'Show your start', say: 'Show me what you have!', do: 'Hold your work up and press Keep a picture.' },
        { title: 'Work on it', say: 'Go for it!', do: 'Make one change, then keep another picture and compare.' },
        { title: 'Get a second look', say: 'Want my eyes on it?', do: 'Press Ask Alien to look. This needs an AI key.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
