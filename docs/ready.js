// Lessons that are ready at once and need no AI key. Each one exists in all four styles of styles.js, with only the parts of that style.
const Ready = (() => {
  // A question. at: where the right answer stands. wrong: each with what is wrong about it.
  const quiz = (q, right, why, at, wrong) => { const all = [...wrong]; all.splice(at, 0, [right, '']); return { q, options: all.map(x => x[0]), answer: at, why, nope: all.map(x => x[1]) }; };
  const card = (front, back, trick) => ({ front, back, trick });

  const thermodynamics = {
    name: 'Thermodynamics', match: /thermo[\s-]?dynami/i,
    can: {
      hands: ['Say why a heated gas pushes harder', 'Explain why a bike pump gets warm', 'Tell which way heat flows by itself'],
      visual: ['Say what the particles do when a gas gets hot', 'Show which way heat flows, and when it stops', 'Follow the energy through an engine'],
      audio: ['Explain temperature and pressure with a dance floor', 'Name the two ways to give a gas energy', 'Say what entropy is with a deck of cards'],
      memorize: ['Say the four laws from memory', 'Tell heat, temperature and entropy apart', 'Name the four kinds of change and the main formulas'],
    },
    rules: ['Hotter means faster particles, on average.', 'Energy is never lost: inner energy grows by the heat and the work you put in.', 'On its own, heat flows from hot to cold, never back.'],
    steps: {
      hands: [
        { title: 'Heat pushes', say: 'Heat makes particles faster, and faster ones hit harder. Prove it: push past 2 bar!',
          tool: { type: 'piston', scene: 'piston', hold: 'volume', goals: [{ say: 'Heat it until the pressure passes 2 bar', when: 'P > 2' }, { say: 'Cool it until the pressure is under 0.7 bar', when: 'P < 0.7' }] },
          do: 'Rub your hands together hard for 10 seconds. Hold them to your cheeks. Your muscles did work, and the rubbing turned it into heat.',
          check: quiz('A closed spray can lies in the hot sun. What happens inside?', 'The pressure goes up', 'Same space, faster particles: they hit the walls harder and more often. That is why these cans must stay out of the sun.', 2,
            [['The pressure goes down', 'Slower particles would do that, and the sun makes them faster.'], ['New gas particles appear', 'The can is closed. The number of particles stays the same.'], ['The particles get bigger', 'Particles do not grow. They only move faster.']]) },
        { title: 'Squeeze makes heat', say: 'No flame this time. Nothing gets in or out. Can you still make the gas hot?',
          tool: { type: 'piston', scene: 'piston', hold: 'heat', goals: [{ say: 'Push the lid until the gas passes 450 K', when: 'T > 450' }, { say: 'Now pull until it drops under 250 K', when: 'T < 250' }] },
          do: 'Take a wide rubber band with no cracks. Hold it to your upper lip and stretch it a bit, fast: it gets warm. Wait 10 seconds, let it go slack: it feels cool.',
          check: quiz('You pump up a bike tire fast and the pump gets warm. Where does that energy come from?', 'From the work of your arms', 'You push, and the push goes into the air as energy. Work can warm a thing up just like a flame can.', 0,
            [['From the cold air outside', 'Cold air does not heat a warmer pump by itself.'], ['From the rubber of the tire', 'The tire only holds the air in.'], ['From nowhere, pumps just make heat', 'Energy never comes from nowhere. Somebody paid for it.']]) },
        { title: 'Heat goes one way', say: 'Hot next to cold. Which way does the heat go? Try to cheat it!',
          tool: { type: 'piston', scene: 'contact' },
          do: 'Put a metal spoon in a mug of warm water, not boiling. Hold the handle and count the seconds until the heat reaches your fingers.',
          check: quiz('You drop an ice cube into a warm drink. What really happens?', 'Heat flows from the drink into the ice', 'Only heat moves, from hot to cold. The drink loses energy and the ice gains it, until both are the same.', 3,
            [['Cold flows from the ice into the drink', 'Cold is not a thing that can flow. Look for what really moves.'], ['Nothing, until you stir it', 'Stirring only makes it quicker.'], ['The ice makes the heat disappear', 'Energy is never lost, so the heat has to go somewhere.']]) },
      ],
      visual: [
        { title: 'Heat lifts the lid', say: 'Move the slider. Watch the dots speed up and lift the lid.',
          tool: { type: 'piston', scene: 'piston', hold: 'pressure', goals: [{ say: 'Heat it until the gas fills 2 liters', when: 'V > 2' }] },
          check: quiz('The lid can move freely and you heat the gas slowly. What stays the same?', 'The pressure', 'The lid rises until the push from inside is equal to the push from outside again.', 1,
            [['The volume', 'Look at the lid again: it goes up.'], ['The temperature', 'You are heating it, so that changes.'], ['The speed of the particles', 'The dots get faster and change color.']]) },
        { title: 'Hot meets cold', say: 'Press the button. Watch the arrow and the colors.',
          tool: { type: 'piston', scene: 'contact', flip: false },
          check: quiz('When does the heat stop flowing?', 'When both sides are equally warm', 'Heat flows because of a difference. No difference, no flow.', 0,
            [['When the hot side reaches 0 K', 'The hot side only cools down to the middle.'], ['When the cold side is the hotter one', 'It can not get past equal by itself.'], ['It never stops', 'Watch the arrow: it shrinks and goes away.']]) },
        { title: 'Inside an engine', say: 'Follow the dots. One path goes in, two come out.',
          tool: { type: 'diagram', layout: 'hub', things: [{ id: 'engine', icon: '⚙️', label: 'Engine', tell: 'Turns a part of the heat into motion.' }, { id: 'hot', icon: '🔥', label: 'Hot side', tell: 'Gives 100 J of heat.' }, { id: 'work', icon: '🚗', label: 'Work', tell: 'Only 30 J move the car.' }, { id: 'cold', icon: '❄️', label: 'Cold side', tell: 'The other 70 J leave as heat.' }],
            flows: [{ from: 'hot', to: 'engine', label: '100 J' }, { from: 'engine', to: 'work', label: '30 J' }, { from: 'engine', to: 'cold', label: '70 J' }] },
          check: quiz('An engine takes in 200 J of heat and does 50 J of work. How much heat goes to the cold side?', '150 J', 'What goes in must come out: 200 J = 50 J of work + 150 J of heat.', 2,
            [['250 J', 'More would come out than went in.'], ['50 J', 'Then 100 J would be missing.'], ['0 J', 'An engine that runs again and again always gives some heat to the cold side.']]) },
      ],
      audio: [
        { title: 'The dance floor', lines: ['Picture a packed dance floor. Every dancer is one tiny particle of air.', 'Slow song: everybody sways. That is a cold gas. Fast song: everybody jumps around. That is a hot gas.', 'So temperature is not a thing that sits in the air. It tells you how wildly the dancers move, on average.',
          'Now think of the walls. Wild dancers bump into them harder, and more often. All those bumps together are the pressure.', 'Make the room smaller while they dance, and every bit of wall gets more bumps. The pressure goes up again.', 'Here the story stops being true: dancers get tired. Particles do not. Left alone, they just keep moving.'],
          talk: { ask: 'In your own words: why does a gas push harder when it gets hot?', good: 'Its particles move faster, so they hit the walls harder and more often.' },
          check: quiz('The song gets faster and the room stays the same size. What happens to the pressure?', 'It goes up', 'Faster dancers, harder bumps, same walls. So more pressure.', 0, [['It goes down', 'That is the slow song.'], ['It stays the same', 'The walls are the same, but the bumps are not.'], ['It drops to zero', 'Then nobody would touch the walls at all.']]) },
        { title: 'The energy piggy bank', lines: ['Every gas has a piggy bank. The coins inside are its inner energy.', 'You can put coins in two ways. Heat the gas, or squeeze it. Squeezing is called work.', 'Coins come out in two ways too. The gas gives off heat, or it pushes something away. That push is work again.',
          'And now the big rule. Coins never come from nowhere, and they never vanish. That is the first law of thermodynamics.', 'Pump up a bike tire, fast. Your arms pay coins in as work. The air gets richer, so the pump feels warm.', 'One thing to keep straight. Heat is not what sits in the bank. Heat is coins on the move, from hot to cold.'],
          talk: { ask: 'What are the two ways to give a gas more energy?', good: 'Heat it, or do work on it by squeezing it.' },
          check: quiz('You give a gas 10 joules of heat. It spends 4 joules pushing up a lid. How much energy did it gain?', '6 joules', '10 came in, 4 went out as work, so 6 stay in the bank.', 1, [['14 joules', 'The push costs energy. It does not add any.'], ['4 joules', 'That is what it spent, not what it kept.'], ['10 joules', 'It did not keep all of it. Something went into the push.']]) },
        { title: 'The soup that goes cold', lines: ['You leave a bowl of hot soup on the table. An hour later it is lukewarm. Nobody is surprised.', 'But did cold soup ever heat itself up, while the room got colder? No. And that is strange, because no energy would be lost.', 'So we need a second law. On its own, heat flows from hot to cold, and not back.',
          'Why? Think of a new deck of cards, all in order. Shuffle it, and it is a mess. Shuffle all day, and it will not fall back into order.', 'There are just so many more messy ways than tidy ways. Energy spreads out for the same reason. That spread is called entropy.', 'And a fridge? It does move heat from cold to warm. But it needs a plug. It pays with work, and the kitchen gets warmer.'],
          talk: { ask: 'Why does cold soup never heat itself up?', good: 'Energy spreads out. All of it gathering in the soup again is so unlikely that it does not happen.' },
          check: quiz('A fridge moves heat from cold to warm. Why does that not break the second law?', 'It uses work from the plug', 'The law is about what happens on its own. The fridge gets help, and it pays for it.', 2, [['It makes cold', 'Cold can not be made. A fridge only takes heat away.'], ['The law is only for soup', 'It counts for everything, from soup to stars.'], ['It destroys the heat', 'Feel behind the fridge: the heat comes out there.']]) },
      ],
      memorize: [
        { title: 'The four laws', say: 'Count up: zero, same. One, never lost. Two, it spreads. Three, never quite there.',
          tool: { type: 'flash', cards: [card('The zeroth law', 'Two things as warm as a third thing are as warm as each other.', 'Zero difference. That is why a thermometer works.'), card('The first law', 'Energy is never made or lost. It only changes form.', 'One bank account: every coin is counted.'),
            card('The second law', 'On its own, heat flows from hot to cold, and entropy never shrinks in total.', 'Two cups, one hot and one cold, end up the same.'), card('The third law', 'You can get close to absolute zero, but never reach it.', 'Three steps to zero, and the last one never ends.')] } },
        { title: 'Six key words', say: 'Heat travels. Temperature tells. Entropy spreads.',
          tool: { type: 'flash', cards: [card('Heat', 'Energy on its way from hot to cold', 'Heat is a traveler. It never sits still.'), card('Temperature', 'How strongly the particles move, on average', 'T for tempo.'), card('Internal energy', 'All the energy of the particles inside', 'Internal: inside.'),
            card('Work', 'Energy passed on by pushing something so it moves', 'No move, no work.'), card('Entropy', 'How spread out the energy is', 'E for everywhere.'), card('Absolute zero', '0 kelvin, or −273.15 °C', 'Two-seven-three, as cold as can be.')] } },
        { title: 'Changes and formulas', say: 'Iso means “the same”. Therm is temperature, bar is pressure, chor is space.',
          tool: { type: 'flash', cards: [card('Isothermal: what stays the same?', 'The temperature', 'Therm, as in thermometer.'), card('Isobaric: what stays the same?', 'The pressure', 'Bar, as in barometer.'), card('Isochoric: what stays the same?', 'The volume', 'Chor comes from the Greek word for space.'),
            card('Adiabatic: what is blocked?', 'Heat. None gets in or out.', 'A closed door for heat.'), card('The ideal gas law', 'P V = n R T', 'Say “piv-nert” out loud.'), card('The first law as a formula', 'ΔU = Q + W, with W the work done on the gas', 'You grow by what you eat and what is pushed into you: U, Q, W.'),
            card('The best an engine can do', '1 − T cold ÷ T hot, both in kelvin', 'Cold over hot, taken away from one.')] } },
      ],
    },
  };

  const topics = { thermodynamics };
  const make = (id, style) => {
    const t = topics[id];
    return { id: `ready-${id}-${style}`, ready: id, style, kind: 'knowledge', title: t.name, blurb: `${t.steps[style].length} steps`, can: t.can[style], steps: t.steps[style], ...(style === 'hands' && { rules: t.rules }) };
  };
  const lessons = Object.entries(topics).flatMap(([id, t]) => Object.keys(t.steps).map(style => make(id, style)));
  return { topics, lessons, lesson: (id, style) => lessons.find(l => l.ready === id && l.style === style),
    // The ready lesson for what the learner typed, or ''. Only when the topic is just that: "Thermodynamics of black holes" is a wish of its own.
    find: words => Object.keys(topics).find(id => topics[id].match.test(words) && String(words).trim().split(/\s+/).length <= 3) || '' };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Ready;
