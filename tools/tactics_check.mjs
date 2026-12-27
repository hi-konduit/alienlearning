// Is the first move of every chess tactic in projects.py really the best one, and by how much?
//     node tools/tactics_check.mjs PATH_TO/stockfish-single.js   (from `npm i stockfish`, in any folder outside this repo)
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { Chess } = createRequire(import.meta.url)('../app/tools/chess.js');
const root = new URL('..', import.meta.url).pathname;
const rows = JSON.parse(execFileSync(root + '.venv/bin/python', ['-c', 'import json, projects; print(json.dumps(projects.TACTIC_ROWS))'], { cwd: root }));
const engine = spawn('node', [process.argv[2]]); let text = '', wake = null, bad = 0;
engine.stdout.on('data', d => { text += d; wake?.(); });
const until = async word => { while (!text.includes(word)) await new Promise(ok => { wake = ok; }); const t = text; text = ''; return t; };
const say = s => engine.stdin.write(s + '\n');
say('uci'); await until('uciok'); say('setoption name MultiPV value 2');
for (const [, name, fen, line] of rows) {
  const game = new Chess(fen); let first;
  for (const m of line.split(' ')) { const got = game.move(m); first ??= got.from + got.to; if (got.san !== m) { bad++; console.log('BAD', name, m, 'is', got.san); } }
  say(`position fen ${fen}`); say('go depth 16'); const all = await until('bestmove'), best = {};
  for (const m of all.matchAll(/multipv (\d) score (cp|mate) (-?\d+) .*? pv (\S+)/g)) best[m[1]] = `${m[4]} ${m[2]} ${m[3]}`;
  const ok = best[1].startsWith(first); if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name, '|', first, '| best:', best[1], '| second:', best[2]);
}
say('quit'); engine.kill(); process.exit(bad ? 1 : 0);
