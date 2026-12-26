// The inside of the code runner. This page is a sandbox: no origin, no network, no storage, no way to the app but messages.
// The page sends the text of a worker (made in code.js). It runs here, and is ended when it takes too long.
let worker = null;
addEventListener('message', e => {
  if (e.source !== parent) return;
  const { id, source, data, limit } = e.data, url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const end = m => { if (!me) return; clearTimeout(clock); me.terminate(); if (worker === me) worker = null; me = null; URL.revokeObjectURL(url); parent.postMessage({ id, end: true, ...m }, '*'); };
  worker?.terminate();
  let me = worker = new Worker(url), clock = setTimeout(() => end({ slow: true }), limit);
  me.onmessage = x => { if (x.data?.end) end({}); else if (me) parent.postMessage({ id, ...x.data }, '*'); };
  me.onerror = x => { x.preventDefault(); end({ error: String(x.message || 'The code broke'), line: x.lineno }); };
  if (data) me.postMessage(data);
});
parent.postMessage({ ready: true }, '*');
