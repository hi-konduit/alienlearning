// Questions about the last six edges, shared by the page, the table maker and the tests.
(function (root) {
  const C = typeof require !== 'undefined' ? require('./cube.js') : root.Cube;
  const SPOT = { UF: '0,1,1', UR: '1,1,0', UB: '0,1,-1', UL: '-1,1,0', DF: '0,-1,1', DB: '0,-1,-1' };
  const at = (s, p, n) => s.find(k => k.p.join() === p && k.n.join() === n).c;
  const yw = c => c === 'Y' || c === 'W';
  const updown = p => { const y = +p.split(',')[1]; return `0,${y},0`; };
  const bad = s => Object.keys(SPOT).filter(n => !yw(at(s, SPOT[n], updown(SPOT[n]))));
  const centreOk = s => yw(at(s, '0,1,0', '0,1,0'));
  const where = (s, name) => {
    const p = s.find(k => k.home.startsWith(SPOT[name] + '|')).p.join();
    return Object.keys(SPOT).find(n => SPOT[n] === p);
  };
  const who = (s, spot) => {
    const h = s.find(k => k.p.join() === SPOT[spot]).home.split('|')[0];
    return Object.keys(SPOT).find(n => SPOT[n] === h);
  };
  const sidesUnder = s => centreOk(s) && !bad(s).length && where(s, 'UL')[0] === 'D' && where(s, 'UR')[0] === 'D';
  const cornersHome = s => s.find(k => k.home.startsWith('-1,1,1|')).p.join() === '-1,1,1';
  const sidesHome = s => cornersHome(s) && where(s, 'UL') === 'UL' && where(s, 'UR') === 'UR';
  const middleKey = s => [who(s, 'UF'), who(s, 'UB'), at(s, '0,1,0', '0,1,0')].join();
  const solved = s => s.every(k => k.p.join() + '|' + k.n.join() === k.home);
  const api = { bad, centreOk, where, sidesUnder, sidesHome, middleKey, solved, at };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LSE = api;
})(this);
