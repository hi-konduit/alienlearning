// The ready-made practice tools of a lesson step. PRACTICE.md is the contract. The AI only fills in data, our own code draws it.
(function (root) {
  const tools = () => root.PracticeTools || {};
  const has = type => typeof type === 'string' && Object.hasOwn(tools(), type);
  // The tidy data of a tool that really works, or null: then the step is still good without it.
  async function ready(spec) {
    if (!spec || !has(spec.type)) return null;
    try {
      const tool = tools()[spec.type], tidy = { ...tool.clean(spec), type: spec.type };
      if (tool.check) await Promise.race([tool.check(tidy), new Promise((_, no) => setTimeout(() => no(new Error('the check took too long')), 8000))]);
      return tidy;
    } catch (e) { root.console?.info?.('practice tool left out:', spec.type, String(e?.message || e).slice(0, 200)); return null; }
  }
  function mount(box, spec, ctx) {
    let part = null, done = false;
    const safe = { ...ctx, done: words => { if (!done) { done = true; ctx.done?.(words); } } };
    try { part = tools()[spec.type].mount(box, spec, safe); } catch (e) { box.textContent = 'This practice tool broke. The lesson works without it.'; root.console?.error?.(e); }
    return { stop() { try { part?.stop?.(); } catch { /* it is going away */ } part = null; } };
  }
  const api = { has, ready, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Practice = api;
})(this);
