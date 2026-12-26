// What good answers there are after each opening line of the page, worked out by a chess engine, so the AI never has to guess them.
//     node tools/openings_more.mjs PATH_TO/stockfish-19-single.js   (from `npm i stockfish`, in any folder outside this repo)
// Writes tools/openings_more.json: { name: [{ line: ['e6', 'Bd3', ...], score: 'Black is better by 1.2 pawns' }] }
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { Chess } = createRequire(import.meta.url)('../app/tools/chess.js');
const root = new URL('..', import.meta.url).pathname;
const openings = JSON.parse(execFileSync(root + '.venv/bin/python', ['-c', 'import json, server; print(json.dumps(server.OPENINGS))'], { cwd: root }));
const engine = spawn('node', [process.argv[2]]); let text = '', wake = null;
engine.stdout.on('data', d => { text += d; wake?.(); });
const until = async word => { while (!text.includes(word)) await new Promise(ok => { wake = ok; }); const t = text; text = ''; return t; };
const say = s => engine.stdin.write(s + '\n');
say('uci'); await until('uciok'); say('setoption name MultiPV value 4'); say('setoption name Hash value 256');
// Answers that people play a lot but that are not among the best.
const OFTEN = { 'Alien Gambit': ['Bg4', 'g6', 'Nbd7'] };
const out = {};
for (const o of openings) {
  const game = new Chess(); for (const m of o.moves) game.move(m);
  if (game.isGameOver?.() ?? game.game_over?.()) continue;
  const rows = {}, white = game.turn() === 'w', legal = game.moves({ verbose: true });
  const look = async (key, only = '') => {
    say(`position fen ${game.fen()}`); say(`go depth 18${only}`);
    for (const m of (await until('bestmove')).matchAll(/^info depth (\d+) .*?multipv (\d) score (cp|mate) (-?\d+) .*? pv (.+)$/gm)) rows[key + m[2]] = m;
  };
  say('ucinewgame'); await look('a');
  for (const san of OFTEN[o.name] ?? []) { const m = legal.find(x => x.san === san); await look(san, ` searchmoves ${m.from}${m.to}`); }
  const seen = new Set();
  out[o.name] = Object.values(rows).filter(m => { const first = m[5].split(' ')[0]; return !seen.has(first) && seen.add(first); }).map(m => {
    const g = new Chess(game.fen()), n = (white ? 1 : -1) * Number(m[4]);
    const line = m[5].trim().split(' ').slice(0, 5).map(u => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    return { line, score: m[3] === 'mate' ? `${n > 0 ? 'White' : 'Black'} mates` : Math.abs(n) < 35 ? 'about equal' : `${n > 0 ? 'White' : 'Black'} is better by ${(Math.abs(n) / 100).toFixed(1)} pawns` };
  });
  console.log(o.name, JSON.stringify(out[o.name]));
}
writeFileSync(root + 'tools/openings_more.json', JSON.stringify(out, null, 1) + '\n'); say('quit'); engine.kill();
