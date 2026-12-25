// Devices.panel(box, { onpick, options }): one row for every kind of device, with its state in words and a Connect or Stop button.
// onpick(kind, connection or null) runs when a device starts or stops. options[kind] goes to Devices.connect, like { serial: { baud: 115200 } }.
(() => {
  const WORDS = { ready: 'Ready', ask: 'Needs your OK', blocked: 'Blocked', none: 'Not found', unsupported: 'Can’t use it here', busy: 'Busy' };
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
  const hex = bytes => bytes.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(' ');
  // The small sign of life for a connected device: which stream, and what to show of it.
  const PROOF = {
    mic: { 'mic.level': (e, p) => { p.bar.style.width = Math.min(100, Math.round(e.peak * 130)) + '%'; }, 'mic.pitch': (e, p) => { if (e.note) p.text.textContent = `I hear ${e.note}`; }, 'mic.onset': (e, p) => { p.text.textContent = 'I heard a hit'; } },
    midi: { 'midi.note': (e, p) => { if (e.on) p.text.textContent = `Last key: ${e.note}, strength ${e.velocity} of 127`; }, 'midi.control': (e, p) => { if (e.control === 64) p.text.textContent = e.pedal ? 'Pedal down' : 'Pedal up'; } },
    gamepad: { 'gamepad.state': (e, p) => { if (e.pressed.length) p.text.textContent = `Last button: ${e.pressed.at(-1) + 1}`; } },
    serial: { 'serial.line': (e, p) => { p.text.textContent = `Last line: ${e.text.slice(0, 80)}`; } },
    hid: { 'hid.report': (e, p) => { p.text.textContent = `Last message: ${hex(e.bytes)}`; } },
    ble: { 'ble.value': (e, p) => { p.text.textContent = e.heartRate != null ? `Heart rate: ${e.heartRate}` : e.battery != null ? `Battery: ${e.battery}%` : `Last message: ${hex(e.bytes)}`; } },
    motion: { 'motion.tilt': (e, p) => { p.text.textContent = `Tilt: ${Math.round(e.beta)}° forward, ${Math.round(e.gamma)}° sideways`; } },
    keys: { 'keys.press': (e, p) => { if (e.down) p.text.textContent = `Last key: ${e.key === ' ' ? 'Space' : e.key}`; } },
  };
  const WAITING = { mic: 'Say something or clap', midi: 'Play a key', gamepad: 'Press a button', serial: 'Waiting for a line', hid: 'Press or turn something', ble: 'Waiting for the sensor', motion: 'Tilt the phone', keys: 'Press a key' };
  const boxes = new WeakMap();

  Devices.panel = (box, { onpick, options = {} } = {}) => {
    boxes.get(box)?.off();
    const list = make('ul', 'devices'), rows = {}, offs = [], notes = {};
    let turn = 0, off = false, was = false;
    for (const [kind, k] of Object.entries(Devices.KINDS)) {
      const li = make('li', 'device'), words = make('div', 'device-words'), head = make('div', 'device-head');
      const state = make('span', 'device-state'), why = make('p', 'device-why'), pick = make('select', 'device-pick'), button = make('button', 'btn', 'Connect');
      const proof = make('div', 'device-proof'), text = make('p'), meter = make('div', 'level'), bar = make('i');
      li.dataset.kind = kind; button.type = 'button'; why.setAttribute('role', 'status'); pick.setAttribute('aria-label', `Which ${k.noun}`);
      head.append(make('h3', '', k.name), state);
      words.append(head, make('p', 'device-can', `Alien ${k.label}.`), why, pick);
      meter.append(bar); meter.setAttribute('aria-hidden', 'true');
      if (kind === 'mic') proof.append(meter);
      proof.append(text);
      li.append(words, button, proof);
      list.append(li);
      const row = rows[kind] = { li, state, why, pick, button, proof, text, bar, video: null };
      button.onclick = () => {
        if (Devices.connected(kind)) return Devices.stop(kind);
        delete notes[kind];
        button.disabled = true; button.textContent = 'Connecting…';
        // Straight from the click, with nothing awaited first: device pickers and iPhones insist on it.
        Devices.connect(kind, { ...options[kind], ...(pick.value && { id: pick.value }) }).catch(e => { notes[kind] = e.message; }).finally(draw);
      };
      pick.onchange = () => {
        if (!Devices.connected(kind)) return;
        Devices.stop(kind);
        Devices.connect(kind, { ...options[kind], ...(pick.value && { id: pick.value }) }).catch(e => { notes[kind] = e.message; }).finally(draw);
      };
      for (const [stream, show] of Object.entries(PROOF[kind] || {})) offs.push(Devices.listen(stream, e => { if (Devices.connected(kind)) show(e, row); }));
    }
    box.replaceChildren(list);

    function paint(kind, found) {
      const row = rows[kind], c = Devices.connected(kind), first = found.find(d => d.connected) || found[0];
      const state = c ? 'on' : first.state;
      row.li.dataset.state = state;
      row.state.textContent = c ? '● Live' : WORDS[state];
      row.why.textContent = notes[kind] || (c ? c.name : first.why);
      row.button.textContent = c ? 'Stop' : 'Connect';
      row.button.className = c ? 'btn line' : 'btn';
      row.button.disabled = false;
      row.button.hidden = state === 'unsupported';
      row.button.setAttribute('aria-label', `${c ? 'Stop' : 'Connect'} ${Devices.KINDS[kind].noun}`);
      // A chooser only when there is something to choose between.
      const named = found.filter(d => d.id);
      const items = named.map(d => [d.id, d.name]);
      if ((kind === 'serial' || kind === 'hid') && items.length) items.push(['', 'Pick another one…']);
      if (kind === 'midi' && items.length > 1) items.unshift(['', 'All of them']);
      row.pick.hidden = items.length < 2 || state === 'unsupported';
      const want = !c ? row.pick.value : c.id === kind ? '' : c.id;
      if (row.pick.dataset.items !== JSON.stringify(items)) {
        row.pick.dataset.items = JSON.stringify(items);
        row.pick.replaceChildren(...items.map(([id, name]) => new Option(name, id)));
      }
      if (items.some(([id]) => id === want)) row.pick.value = want;
      row.proof.hidden = !c;
      if (!c) { row.video?.remove(); row.video = null; row.text.textContent = ''; row.bar.style.width = 0; return; }
      if (kind === 'camera') {
        if (row.video?.srcObject !== c.video.srcObject) {
          row.video?.remove();
          const v = row.video = make('video');
          v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = c.video.srcObject; v.style.transform = c.video.style.transform;
          v.setAttribute('aria-label', 'What the camera sees');
          row.proof.prepend(v); v.play().catch(() => {});
        }
      } else if (!row.text.textContent) row.text.textContent = WAITING[kind];
    }
    async function draw() {
      const me = ++turn, found = await Devices.scan();
      if (me !== turn || off) return;
      if (was && !box.isConnected) return stop();  // the page moved on
      was ||= box.isConnected;
      for (const kind in rows) paint(kind, found.filter(d => d.kind === kind));
    }
    offs.push(Devices.on('change', e => {
      if (e.type === 'connected') delete notes[e.kind];
      else if (e.message) notes[e.kind] = e.message;
      else if (e.type === 'plugged') delete notes[e.kind];
      if (['connected', 'stopped', 'unplugged'].includes(e.type) && onpick && box.isConnected) onpick(e.kind, Devices.connected(e.kind));
      draw();
    }));
    function stop() { off = true; offs.splice(0).forEach(f => f()); }
    const panel = { off: stop, refresh: draw, ready: draw() };
    boxes.set(box, panel);
    return panel;
  };
})();
