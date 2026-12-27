// The four ways a learner can pick to learn. A lesson in one of them has only the parts named here: lesson.py asks the AI for nothing else,
// and styled.js shows nothing else. The learner picks for themself, and can pick another one for every lesson.
const Styles = (() => {
  const ALL = {
    hands: { name: 'Hands-on', what: 'Do it yourself', get: 'A thing to play with, a small real-world challenge and 3 rules to keep. No lecture.', example: 'You heat a gas on the screen until it pushes with 2 bar. Then you rub your hands and feel why.',
      parts: ['say', 'tool', 'do', 'rules', 'check'], done: 'I did it!', steps: 3 },
    visual: { name: 'Visual', what: 'See it move', get: 'One moving picture with a few short labels. Hardly any text.', example: 'Heat goes in. You watch the dots speed up until they lift a piston.',
      parts: ['say', 'tool', 'check'], done: 'I see it!', steps: 3 },
    audio: { name: 'Audio & story', what: 'Just listen', get: 'A short podcast with a story, then you say it back. Nothing to look at.', example: '“Picture a packed dance floor. Slow song: a cold gas. Fast song: a hot gas...”',
      parts: ['lines', 'talk', 'check'], done: 'Quiz me!', steps: 3 },
    memorize: { name: 'Memorize', what: 'Quick drill', get: 'Flashcards, memory tricks and quick rounds. The ones you miss come back.', example: '“Isobaric: what stays the same?” You flip the card. “The pressure. Bar, as in barometer.”',
      parts: ['say', 'tool'], done: 'Next deck', steps: 3 },
  };
  const has = id => typeof id === 'string' && Object.hasOwn(ALL, id);
  return { ALL, ids: Object.keys(ALL), has,
    // What counts for the next lesson: the pick for just this one, else the saved default, else '' (then the page asks).
    now: (once, saved) => (has(once) ? once : has(saved) ? saved : ''),
    shows: (id, part) => has(id) && ALL[id].parts.includes(part) };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Styles;
