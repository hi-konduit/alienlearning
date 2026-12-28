"""Things people really want to finish, worked out once and checked, so the AI never has to guess them. app/pages.js uses the same list.

names: the topic is meant when every phrase of one row is in the learner's words. kinds: the same word can mean something else (a roux is also a sauce). levels: who gets this row (no levels: everybody).
whole: the row is only for the general wish: with a named song or one of the words in "but" it is not used at all. cards: the ready cards for the memorize style.
but: with one of these words they want only a piece of it, so the AI picks the stages. drawn: the styles that get the pictures of "show" (without it: hands and visual). most: the most steps, when there are only so many checked positions.
parts: the stages, one step each, for a learner of one of the levels in "stages". show: what the page itself draws for each stage.
The cube moves are the ones of app/roux.js, which tests/cube.test.js proves. The chess rows were checked with tools/tactics_check.mjs."""

import re

NEW = ["beginner", "intermediate"]

CRANE = """The classic origami crane, stage by stage. This is right for sure: use these folds in this order, no others.
1. A square sheet, coloured on one side. Coloured side UP: fold it corner to corner, both ways, and open it again. Turn it over, white side UP: fold it in half edge to edge, both ways, and open it again. Now there are 4 crease lines through the middle.
2. Square base: open the sheet flat and hold it like a diamond, white side up. Its middle is still in the middle. Bring the left, the right and the top corner down onto the bottom corner. It falls flat into a small square with 4 layers of paper at the open bottom corner. Only now the closed corner, which was the middle of the sheet, is at the top.
3. Only the top layer: fold the lower left and the lower right edge in to the middle line. It looks like a kite. Fold the small triangle at the top down over it. Crease hard, then open these three folds again.
4. Petal fold: lift only the top layer at the open bottom corner and pull it all the way up. The two sides come in to the middle line along the creases. Press it flat: a long thin diamond.
5. Turn it over and do stages 3 and 4 again on the other side. This is the bird base: a long diamond with a slit from the bottom up to the middle, so it has two legs.
6. Fold the two lower edges of the top layer in to the middle line, along the slit. Turn it over and do the same there. Now both legs are thin.
7. Inside reverse folds: open one leg a little, push it up between its own two layers, and press it flat so it points up and out. That is the neck. The other leg the same way: the tail. Then push the tip of the neck down and inside in the same way: the head with its beak.
8. Fold one wing down in front and the other one down behind. Hold the front of the body under the neck with one hand and the tail with the other, and pull gently apart: the body opens a little and the crane is done.
Paper of about 15 cm (6 inches) is easy to fold. Sharp creases and corners that meet exactly matter most in stages 1 and 2.
"""

GRIP = """Hold it with yellow on top, green in front, red on the left, orange on the right, blue behind and white below. Say how to hold it in step 1 only, and explain each new move letter in a few words. The page draws the cube for each step itself, so do not write "moves". Do not describe other colours. Never turn the whole cube over in a task or a question, and never ask where things are when somebody holds it another way."""

BLOCK = """The first block of the Roux method, right for sure. """ + GRIP + """
The first block is 1 wide, 2 tall and 3 long: the bottom two rows of the red (left) side. It has the red centre and 5 pieces: the red-white edge, the white-red-blue corner with the red-blue edge (the back pair), and the white-red-green corner with the red-green edge (the front pair). The top layer does not matter yet.
Order: the red-white edge under the red centre, white facing down. Then the back pair, then the front pair. The two pairs may also be swapped.
Red-white edge: when it is in the top layer above the red centre with white facing up, L2 puts it in place. When red faces up there, bring it to the front of the top layer first, then F' L.
Back pair: join corner and edge in the top layer so their colours match, then for example U2 L U L' puts it in the back. Front pair: join them, then for example U' L' U L puts it in the front. These are examples: the pieces can start somewhere else.
F' means turn the front side anticlockwise as you look at it. L2 means turn the left side half way round.
For somebody who does this already: look for all 5 pieces before the first move, plan the red-white edge and the first pair during the inspection, make pairs while another piece goes home, and count moves: under about 12 is good for one block. Turning the whole cube so another colour is on the left gives more choices.
"""

ROUX = """The whole Roux method, right for sure. """ + GRIP + """
1. First block: a brick 1 wide, 2 tall and 3 long on the red (left) side. Red-white edge under the red centre, then the back pair (white-red-blue corner and red-blue edge), then the front pair (white-red-green corner and red-green edge).
2. Second block: the same brick on the orange (right) side, with only the moves R, r, M and U, because they never touch the first block. Little r turns the right side and the middle slice together. M turns only the middle slice, down at the front.
3. Yellow on top corners up: Sune is R U R' U R U2 R'. No yellow corner on top: hold yellow facing left at the front left corner. One: hold it at the front left. Two: hold yellow facing you at the front left. Do Sune, count again, at most 3 times.
4. Put the top corners in order: find the side whose two top corners show the same colour and hold it on the left. R U R' F' R U R' U' R' F R2 U' R' swaps the other two. No such side: do it once from anywhere and look again. Then turn the top until the corners match the blocks.
5. Last six edges, only with M and U. First make the top centre yellow or white. An edge is good when yellow or white faces up or down, else it is flipped. The number of flipped edges is always even. Three flipped on top as an arrow with its tip at the back, and one flipped below at the back: M U M flips all four.
6. Bring the red-yellow and the orange-yellow edge both to the bottom of the middle slice. Turn the top so the red corners are on the other side (front or back) from the red edge, do M2, then turn the top home.
7. The last four edges: M moves with U2 between them. When you are done, the cube is solved.
"""

TACTICS = """Real chess positions, each checked with a chess engine: the first move is the best one. White moves. Every step uses exactly one of them, no two steps the same: copy "fen" and put all its moves into "line", with "side": "white" and no "before". Never make up another position. The page shows the position of this step and plays its moves, so "do" never asks them to count moves. Any question is about an idea in words (what makes it work, what would stop it): it never asks for the best move and never names a position that this step does not show.
"""
TACTIC_ROWS = [  # who it is for, what it shows, fen, moves, why
    ("new", "knight fork", "r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/6K1 w - - 0 1", "Nc7+ Kd7 Nxa8", "the knight attacks the king and the rook at the same time, and the king has to move"),
    ("new", "knight fork of king and queen", "6k1/5ppp/8/3q1N2/8/8/5PPP/6K1 w - - 0 1", "Ne7+ Kf8 Nxd5", "the check on the king comes first, so the queen is lost"),
    ("new", "pin", "4k3/1p1q1ppp/8/8/P7/8/1PP2PPP/R4BK1 w - - 0 1", "Bb5 Qxb5 axb5", "the queen stands in front of her king on the same diagonal and can not leave it, and the pawn on a4 guards the bishop"),
    ("new", "skewer", "3q4/pp3ppp/8/3k4/8/8/PPP2PPP/R5K1 w - - 0 1", "Rd1+ Ke6 Rxd8", "the king is in front and has to step aside, then the queen behind it falls"),
    ("new", "discovered attack", "r1b2rk1/pp3ppp/8/8/3q4/3B4/PPP2PPP/R2Q1RK1 w - - 0 1", "Bxh7+ Kxh7 Qxd4", "the bishop moves away with check and opens the line of the white queen to the black queen"),
    ("new", "back rank mate", "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", "Rd8#", "the king is shut in by its own pawns"),
    ("strong", "decoy into a knight fork", "6k1/1q3ppp/8/3N4/8/8/5PPP/2R3K1 w - - 0 1", "Rc8+ Qxc8 Ne7+ Kf8 Nxc8", "the rook is given up to pull the queen onto a square where the knight forks her and the king"),
    ("strong", "smothered mate", "5r1k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1", "Qg8+ Rxg8 Nf7#", "the queen forces the rook next to its king, so the king has no free square"),
    ("strong", "Anastasia's mate", "5r1k/1b2Nppp/8/2R5/4Q3/8/5PPP/6K1 w - - 0 1", "Qxh7+ Kxh7 Rh5#", "the knight on e7 guards g8 and g6, the rook closes the h-file"),
    ("strong", "Opera mate", "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1", "Qb8+ Nxb8 Rd8#", "the queen pulls the knight off the d-file, and the bishop on g5 guards d8"),
]


def mirrored(row):
    """The same position with left and right swapped: just as true, because nobody can castle in it."""
    who, name, fen, moves, why = row
    swap = str.maketrans("abcdefgh", "hgfedcba")
    rows, rest = fen.split(" ", 1)
    return who, name + ", mirrored", "/".join(r[::-1] for r in rows.split("/")) + " " + rest, re.sub(r"[a-h](?=x|[1-8])", lambda m: m[0].translate(swap), moves), re.sub(r"\b[a-h](?=[1-8]\b|-file)", lambda m: m[0].translate(swap), why)


def tactics(who):
    rows = [r for r in TACTIC_ROWS if r[0] == who]
    return TACTICS + "\n".join(f'- {name}: "fen": "{fen}", line: {moves}. Why: {why}.' for _, name, fen, moves, why in rows + [mirrored(r) for r in rows if " - - " in r[2]]) + "\n"


def cube(keep, alg="", **more):
    return {"cube": {"keep": keep, **({"alg": alg} if alg else {}), **more}}


LEFT = {"view": "left"}


def ask(q, right, why, *wrong):
    """A question for a step, written by hand: an AI that can not see the cube or the paper makes up a wrong answer. wrong: (option, what is wrong with it)."""
    return {"check": {"q": q, "options": [right, *(w for w, _ in wrong)], "answer": 0, "why": why, "nope": ["", *(n for _, n in wrong)]}}


CRANE_ASKS = [
    ask("Both kinds of folds are done and opened again. How many creases run through the middle?", "4", "Two run from corner to corner and two from edge to edge.",
        ("1", "One fold is only the start."), ("2", "That counts only one kind of fold."), ("8", "Each crease runs right through the middle, so its two halves are one crease.")),
    ask("The square base is flat. Where is the middle of the sheet now?", "At the closed corner on top", "The three corners came down, and the middle stayed behind as the closed tip.",
        ("At the open corner at the bottom", "The loose corners of the sheet meet there."), ("In the centre of the small square", "Look for the spot where all the creases meet."), ("At the left corner", "That is only a folded edge.")),
    ask("You creased the three kite folds hard. What now?", "Open them again", "They are only guide lines: the petal fold needs the paper free.",
        ("Leave them closed", "Then there is nothing free to lift next."), ("Fold all the layers the same way at once", "Only the top layer has these folds here."), ("Cut along them", "A crane needs no cuts.")),
    ask("What do you lift in the petal fold?", "Only the top layer at the open corner", "It goes all the way up while its two sides come in. That leaves a long thin diamond.",
        ("All the layers at once", "The other layers are for the back side."), ("The closed corner on top", "It is closed, so there is nothing to lift."), ("The left and the right corner", "Those come in by themselves.")),
    ask("How do you know that the bird base is right?", "It is a long diamond with a slit at the bottom", "The slit makes two legs. They become the neck and the tail.",
        ("It is a kite with a flat top", "It looks like that before the petal fold."), ("It is a small square", "That was the square base."), ("It is a long diamond that is closed at both ends", "Then nothing can become the neck and the tail.")),
    ask("Where do the lower edges go to make the legs thin?", "In to the middle line, along the slit", "On the front and on the back. Then both legs are thin.",
        ("Up to the top point", "That folds the legs away."), ("Out to the sides", "That makes the shape wider."), ("Across the slit, onto the other leg", "Then the two legs are stuck together.")),
    ask("Where does a leg go when it becomes the neck?", "Up between its own two layers", "This is an inside reverse fold: the paper around the neck holds it in place.",
        ("Up in front of the body", "Then it lies on top and falls down again."), ("Up behind the body", "Then nothing holds it."), ("Straight down", "It points down already.")),
    ask("The wings are down. How does the body open?", "Hold it under the neck and at the tail, and pull gently apart", "The body opens a little, and the crane is done.",
        ("Pull the head", "The head is thin and loses its shape."), ("Pull both wings down hard", "That can tear the paper."), ("Open the folds again, one by one", "Then you have a flat sheet again.")),
]
BLOCK_ASKS = [
    ask("Which piece belongs in the first block?", "The white-red-blue corner", "The block is the bottom two rows of the red side, so its corners have white and red.",
        ("The white-orange-blue corner", "Orange is on the other side."), ("The yellow-red-green corner", "Yellow pieces live in the top layer."), ("The red-yellow edge", "Yellow pieces live in the top layer.")),
    ask("The red-white edge is in the top layer, right above the red centre. White faces up. Which move puts it home?", "L2", "Half a turn of the left side takes it from the top to the bottom, and white then faces down.",
        ("L", "That stops half way, in the middle row."), ("U2", "That carries it to the orange side."), ("F' L", "Those moves are for when red faces up.")),
    ask("U2 L U L' puts the back pair in. Why does the last move L' matter?", "It brings the red-white edge back home", "L carries the red-white edge away. L' brings it back, together with the pair.",
        ("It turns the yellow centre up again", "Turning a side never moves the yellow centre."), ("It repairs the orange side", "L never touches the orange side."), ("It turns the pair upside down", "The pair must stay the way it is.")),
    ask("The back pair is in. Which two pieces make the front pair?", "The white-red-green corner and the red-green edge", "Green is in front, so the front pair has green in both pieces.",
        ("The white-red-blue corner and the red-blue edge", "That is the pair you just put in."), ("The white-orange-green corner and the orange-green edge", "Those belong on the other side."), ("The yellow-red-green corner and the red-yellow edge", "Yellow pieces live in the top layer.")),
    ask("Your cube is scrambled. What do you bring home first?", "The red-white edge", "It goes under the red centre first. Then both pairs have a place to join it.",
        ("The front pair", "In our order the pairs come later."), ("The yellow corners", "The top layer does not matter yet."), ("The orange centre", "Centres never leave their place.")),
]
ROUX_ASKS = [
    ask("The first block is done. What do you see?", "The bottom two rows of the red side are done", "The block is 1 wide, 2 tall and 3 long. The top row comes later.",
        ("All 9 red squares are done", "The top row can still be mixed."), ("The whole white side is done", "Only one row of it is done so far."), ("The top layer is done", "That one comes much later.")),
    ask("You build the second block. Which moves leave the first block alone?", "R, r, M and U", "They only turn the right side, the middle slice and the top.",
        ("L and L2", "They turn the first block itself."), ("F and B", "They carry corners of the first block away."), ("D and D2", "They turn its bottom row away.")),
    ask("No yellow corner is on top. At the front left corner, yellow faces left. What do you do now?", "Do Sune", "That is the right way to hold it. Do Sune, then count the yellow corners again.",
        ("Swap two top corners", "That comes later, when yellow is up on all four."), ("Start with the last six edges", "The corners come first."), ("Turn the right side half way", "That breaks the second block.")),
    ask("On one side, the two top corners show the same colour. Where does that side go before you do the moves?", "On the left", "The moves swap the two corners on the right, so the good pair waits on the left.",
        ("On the right", "The moves would pull the good pair apart."), ("In front", "One corner of the good pair would move."), ("Anywhere, it is the same", "The moves always swap the same two places.")),
    ask("When is one of the last six edges flipped?", "Yellow or white faces to the side", "An edge is good when its yellow or white faces up or down.",
        ("Yellow faces up", "Up counts as good."), ("White faces down", "Down counts as good."), ("It is in the wrong place", "Place and flip are two different things.")),
    ask("Where do the red-yellow and the orange-yellow edge both go first?", "To the bottom of the middle slice", "From there M2 takes them both up at once, and the last turn of the top puts them on their sides.",
        ("Into the two blocks", "The blocks are done and stay done."), ("One to the left, one to the right", "That is where they end, not where they go first."), ("To the top, side by side", "They have to go down first.")),
    ask("Only four edges are left, all in the middle slice. Which moves finish the cube?", "M moves with U2 between them", "They only move those edges and keep the blocks and corners safe.",
        ("Sune again", "That would turn the corners again."), ("R and L", "They break the blocks."), ("Only turns of the top", "They never reach the edges at the bottom.")),
    ask("You solve alone. Both blocks are done. What comes next?", "Yellow up on the top corners", "After the blocks come the top corners, then the last six edges.",
        ("The last four edges", "The corners come before the edges."), ("The white cross", "Roux has no cross."), ("All edges of the top", "Those are part of the last six, after the corners.")),
]

# The four chords most first songs use. Finger places: SHAPES in app/practice/music.js; tests/test_length.py compares them.
HEAT_NEW = """Why heat flows from hot to cold, stage by stage, right for sure. Only heat flows, never cold.
1. Temperature tells how much the particles of a thing jiggle. In a hot thing they move faster on average than in a cold thing made of the same stuff.
2. Where the two touch, fast particles bump into slow ones. On average the fast one loses speed and the slow one gains it. So energy moves over to the cold side, bump after bump. That is heat.
3. It ends when both are equally warm: then as much energy goes one way as the other. It practically never goes back by itself, because there are far more ways to spread the energy over all the particles than to gather it in one half.
"""
HEAT = """Why heat flows from hot to cold, for somebody who knows the gas laws and the first law, stage by stage, right for sure. Only heat flows, never cold.
1. The first law does not choose a direction: heat from cold to hot would also keep the energy the same. Something else has to choose, and that is counting: in how many ways can the energy be spread over the atoms?
2. A tiny model: 3 atoms on the left, 3 on the right, and 6 equal packets of energy. All 6 packets on the left: 28 ways. 3 packets on each side: 100 ways. With 30 atoms on each side and 60 packets, the even split already has more than 15 billion times as many ways as all on the left. No force pushes the heat: the packets wander at random, and nearly every way they can end up is a spread one.
3. The number of ways, on a scale that adds up, is the entropy. A thing that loses heat loses entropy: heat divided by its temperature in kelvin. The colder thing gains more, because it divides by a smaller number. 600 joules from 400 kelvin to 300 kelvin: minus 1.5, plus 2, together plus 0.5 joules per kelvin. A fridge moves heat the other way only because work is put in, and the total entropy still goes up.
"""
GUITAR = """First guitar chords, stage by stage, right for sure. String 1 is the thinnest string, string 6 the thickest. Frets are counted from the head of the guitar. Press just behind the metal fret, with the tip of the finger. The page shows the finger places, so "say" is about the one new thing of its stage and never a list of all this.
1. Em: middle finger on string 5 at fret 2, ring finger on string 4 at fret 2. Strum all six strings.
2. C: index finger on string 2 at fret 1, middle finger on string 4 at fret 2, ring finger on string 5 at fret 3. Strum from string 5, string 6 stays silent. From Em, the middle finger moves from string 5 to string 4.
3. G: index finger on string 5 at fret 2, middle finger on string 6 at fret 3, ring finger on string 1 at fret 3. Strum all six strings.
4. D: index finger on string 3 at fret 2, middle finger on string 1 at fret 2, ring finger on string 2 at fret 3. Strum from string 4, strings 5 and 6 stay silent.
5. The loop: G, D, Em, C, four slow strums on each, then again from G. Nothing new to learn: only the changes.
"""
PIANO = """Piano chords for a pop song, stage by stage, right for sure. Right hand only, always fingers 1, 3 and 5: thumb, middle finger and little finger. All white keys, with one white key skipped between two fingers. The page draws the keys, their names and the finger numbers, so "say" is one short sentence about the new thing of its stage and never a list of all this.
1. C: C, E and G, thumb on middle C, pressed together.
2. C to G: the G chord is G, B and D, thumb on the G below middle C. The hand keeps its shape and moves to the left.
3. Am: A, C and E, thumb on the A below middle C. It is a minor chord, and it sounds sadder.
4. F: F, A and C, thumb on the F below middle C, two white keys left of the A.
5. The loop: C, G, Am, F, four slow beats on each, then again from C. Many pop songs use it. Nothing new to learn: only the changes.
"""
# For somebody who already solves with Roux. Every turn, count and question here is proven with the app's own cube in tests/cube.test.js.
STRONG = """Yellow is on top, green in front, red on the left, orange on the right, blue behind and white below. The learner solves the cube with Roux already. So never say what a block or a move letter is or how to hold the cube, and leave out praise for easy things. The page draws the cube for each step itself, so do not write "moves". Use only the turns and numbers written here. The learner has a cube in hand: every "do" is done with that cube and nothing else, no coins, cards or other things in its place."""
BLOCK_FAST = """A faster first block in the Roux method, right for sure. """ + STRONG + """
1. Before the first turn, find all five pieces: the red-white, red-blue and red-green edges and the white-red-blue and white-red-green corners. Plan the red-white edge and the back pair as one line of turns, then close your eyes and do it. While it runs, follow the front pair in your head. Do: mix the cube, plan those three pieces, do them without looking, then open your eyes and point at the front pair.
2. Once the red-white edge stands, R, r, M, U, F and B can never move it. Only L and D do. So make the back pair with those six and touch L only to put the pair in. Do: mix, build the red-white edge, then the back pair, and turn D not once.
3. Once the back pair stands too, five turns are still free: R, r, M, U and F leave the finished part alone, B does not. When the front pair lies on top at the front left, with red-green right above the green centre, one single F' puts it in, where most people use L. Do: on a finished block do F, look how the front pair lies on top, then bring it home with F'.
4. You may also build the front pair first. Then it is the other way round: B stays free and F is gone. Look which pair is nearly together after the mix, and start with that one. Do: mix five times, and each time only say which pair is nearer together and which turn stays free for the other one.
5. Practice: five mixes, no clock. For each one look as long as you like, say the whole block out loud, then do it without looking. Do exactly that with the cube, and write down how many turns it took and which piece you lost.
"""
ROUX_FAST = """Getting faster with the whole Roux method, right for sure. """ + STRONG + """
1. First block: in the look before the first turn, plan the red-white edge and the back pair, and know where the front pair will be when they stand. A stop between the pairs costs more time than a few extra turns. Do: three mixes, build only the first block, and never stop between the pairs, even if you must turn slowly.
2. Second block: only R, r, M and U leave the first block alone, so the hands never have to move. While one pair goes in, the eyes already look for the next. After both blocks only M and U are free. Do: build a second block slowly and say where the next pair is before the first one is in.
3. Corners: one look, one row of turns, in place of up to three times Sune. Of the 27 ways the yellow corners can lie, only 4 need one Sune, 10 need two and 12 need three. Two yellow tops side by side on the right: when the two left corners show yellow to the front and to the back, do R U R' U' R' F R F'. When both show yellow to the left, do F R U R' U' F'. Both leave the blocks alone. After that the corners still have to be put in order. Do: on a solved cube do F U R U' R' F'. Now both left corners show yellow to the left. Solve it with F R U R' U' F'.
4. Flipped edges: count them while the last corner turns run. The number is always even. The best case is the arrow: three flipped on top and one flipped below, with the good top edge on the other side from the flipped one below. Good one at the front, flipped one below at the back: M U M. Good one at the back, flipped one below at the front: M' U M. Three turns fix all four. Two flipped ones cost 7 or 8 turns with M and U, so look at the edges before you decide. Do: on a solved cube do M' U' M, find the arrow, then fix it with M' U M.
5. The red-yellow and orange-yellow edges: from any place they are home in at most 5 turns. While you do it, watch the other four edges. Do: solve up to this point five times and say where the white edges are before you turn the top home.
6. The last four edges: always M, M' or M2 with U2 between, never a single U. No case needs more than 8 turns. Look which case it is before the first turn, then do it without a stop. Do: on a solved cube do U2 M' U2 M, look at the edges, then solve them with M' U2 M U2.
"""
FRIDGE_NEW = """How a refrigerator works, stage by stage, right for sure. A refrigerator never makes cold and cold never moves: only heat moves. The page draws the picture of each step itself.
1. A refrigerator is a heat mover. It takes heat out of the food and the air inside and lets it go in the kitchen. The food gets cold because heat leaves it.
2. A liquid that evaporates takes heat from what it touches: that is why wet skin feels cold. In the pipes of the cold part a special liquid, the refrigerant, evaporates at a very low temperature. It takes the heat for that from inside the refrigerator.
3. The compressor is the pump that hums. It sucks the gas in and squeezes it. Squeezed gas gets hot, hotter than the kitchen. That is the trick: now the heat can flow out into the kitchen by itself.
4. The hot gas goes through long pipes at the back or in the side walls. There it gives its heat to the kitchen air and turns back into a liquid. That is why those places feel warm.
5. Then the liquid goes through a very thin tube. Behind it the pressure is low, so a part of the liquid evaporates at once and all of it gets very cold. Now it can take in heat again.
6. So it goes round and round: evaporate inside, squeeze, let the heat go outside, thin tube. The kitchen gets all the heat from the food plus all the electricity that the compressor uses.
"""
FRIDGE = """How a refrigerator works, for somebody who knows what heat, pressure and evaporation are, stage by stage, right for sure. Only heat moves, never cold. The page draws the picture of each step itself.
1. The boiling point depends on the pressure. Isobutane, the usual refrigerant in a home, boils at about -12 degrees C at normal air pressure, and at about 40 degrees C when the pressure is about 5.3 bar. So one and the same stuff can boil inside a cold box and condense in a warm kitchen. The pressure decides which one it does. Do: take a cold can out of the refrigerator and put it in warm air. Water from the air condenses on the metal, the same change that isobutane makes in the warm pipes. No stove and no hot water.
2. The heat moves with the change from liquid to gas, not with warming up. One gram of isobutane takes in about 365 joules when it evaporates. One gram of water that warms up by one degree takes only 4.2. So a small flow carries a lot of heat, and it stays at nearly the same temperature while it does. Do: put one drop of water on the back of your hand and blow on it. The drop takes heat from the skin while it evaporates, so the skin feels cold.
3. Compressor and throttle keep up two pressures. The compressor puts in work and lifts the gas to the high pressure, hotter than the kitchen, so it condenses there. The throttle, a thin tube, lets the pressure fall without taking out heat or work: a part of the liquid evaporates, takes the heat for that from the rest, and the whole mix drops to about -20 degrees C. Do: while your refrigerator hums, feel its outside walls and then the back wall inside. A warm patch outside is the high pressure side, the cold wall inside is the low pressure side.
4. The energy has to add up: heat given to the kitchen = heat taken from inside + work of the compressor. With 200 joules from inside and 80 joules of work, 280 joules go into the kitchen. Heat taken out divided by work is the COP, here 200 / 80 = 2.5. A COP above 1 breaks no law, because the heat is moved and not made. Do: put 10 coins down for the heat from inside and 4 more for the work, that is a COP of 2.5, then count what the kitchen gets: 14.
5. The second law sets the limit: the best possible COP is the cold temperature divided by the difference, both in kelvin. 5 degrees C inside and 25 degrees C in the kitchen: 278 / 20, about 14. In a kitchen of 35 degrees C: 278 / 30, about 9. Real ones stay far below that, because heat only flows into and out of the pipes when there is a gap in temperature. Do: work out the limit for a kitchen of 30 degrees C on paper: 278 / 25, about 11.
"""
GUITAR_ASKS = [
    ask("Em sounds dull on one string. What do you try first?", "Press closer to the fret, with the fingertip", "Near the metal fret a light press is enough, and the tip leaves the other strings free.",
        ("Lay the finger down flat", "A flat finger touches the strings beside it."), ("Move the finger to the next fret", "That is another note."), ("Strum harder", "A string that is not pressed well stays dull.")),
    ask("You go from Em to C. Where does the middle finger go?", "From string 5 to string 4", "It stays at fret 2 and moves over by one string.",
        ("It stays where it is", "In C the ring finger presses string 5."), ("From string 5 to string 6", "String 6 is silent in C."), ("Up to fret 3", "In C fret 3 belongs to another finger.")),
    ask("Your G has a wrong note on the thickest string. Which finger do you check?", "The middle finger", "It presses string 6, the thickest one, at fret 3.",
        ("The index finger", "It is on string 5."), ("The ring finger", "It is on the thinnest string."), ("None, that string is open", "It is open in Em, not in G.")),
    ask("You strum D and hear a deep boom that does not fit. What went wrong?", "You hit string 5 or 6", "D starts at string 4. The two thick strings stay silent.",
        ("You strummed too slowly", "Slow strums do not add a deep note."), ("You missed string 1", "Then a high note is missing, not a deep one."), ("The ring finger is on string 2", "That is where it belongs.")),
    ask("You play the loop, and the change to C always comes late. What helps most?", "Loop only Em to C, slowly", "Practise the one change that fails, slowly, until it is on time. Then put it back.",
        ("Play the whole loop faster", "Then that change comes even later."), ("Leave C out", "Then you never learn the change."), ("Strum louder", "The fingers are late, not the strum.")),
]
PIANO_ASKS = [
    ask("You play C, E and G. Which key do you skip between C and E?", "D", "A chord like this takes a white key, skips one, and takes the next.",
        ("B", "It lies to the left of C."), ("F", "It lies between E and G."), ("None, they touch each other", "One white key lies between them.")),
    ask("Your hand plays C and goes to G. What stays the same?", "The shape of the hand", "Fingers 1, 3 and 5 keep their distance. Only the place on the keys changes.",
        ("The key under the thumb", "The thumb goes from C to G."), ("All three notes", "Only G is in both chords."), ("Nothing at all", "Look at the space between your fingers.")),
    ask("C has the notes C, E, G. Am has A, C, E. Which notes do they share?", "C and E", "Two of the three notes are the same, so the change sounds smooth.",
        ("Only C", "There is one more."), ("E and G", "One of these is not in A minor."), ("A and C", "One of these is not in C major.")),
    ask("Your thumb is on F. Which keys do the other two fingers of the F chord press?", "A and C", "Skip one white key each time: F, skip G, A, skip B, C.",
        ("G and A", "They lie side by side. Skip a key."), ("A and B", "The last step skips no key."), ("G and B", "You skipped a key too late.")),
    ask("In the loop C, G, Am, F your song slows down before every F. What helps most?", "Loop only Am to F, slowly", "Practise the one change that fails, slowly, until it is on time. Then put it back.",
        ("Play everything faster", "Then that change comes even later."), ("Leave F out", "Then the song misses a chord."), ("Press the keys harder", "The hand is late, not weak.")),
]

TACTIC_ASKS = [  # one for each "strong" row, in its order: the same trick with one piece on another square
    ask("Put the black king on h8 instead of g8 and play the same line: Rc8+ Qxc8 Ne7. Does it still win the queen?", "No, Ne7 gives no check now", "A knight on e7 attacks g8, not h8, so the queen has time to run.",
        ("Yes, the knight still forks both", "Look which squares a knight on e7 attacks."), ("Yes, the rook wins her alone", "She takes that rook for free."), ("No, Rc8 gives no check now", "The eighth rank is open all the way to h8.")),
    ask("The same smothered mate, but one thing is different. What saves Black after Nf7+?", "The pawn on h7 is missing", "Then h7 is free and the king steps out.",
        ("Black has one more pawn on a7", "That is far away from the king."), ("The white king is on h1", "It plays no part in this line."), ("White has no queen any more", "She was given up in the line anyway.")),
    ask("Put the white knight on c6 instead of e7 and play the same line: Qxh7+ Kxh7 Rh5+. What does Black do?", "The king runs to g8 or g6", "Only a knight on e7 guards both of these squares.",
        ("The bishop takes the rook", "No diagonal goes from b7 to h5."), ("The pawn takes the rook", "A pawn on g7 does not reach h5."), ("The king takes the rook", "From h7 the rook on h5 is two squares away.")),
    ask("Put the white bishop on e3 instead of g5 and play the same line: Qb8+ Nxb8 Rd8+. What does Black do?", "Takes the rook with the king", "Only the bishop on g5 guards d8.",
        ("Nothing, it is still mate", "Ask who guards the rook."), ("Takes the rook with the bishop", "A bishop on f8 can not move along the rank."), ("Takes the rook with the knight", "From b8 a knight reaches a6, c6 and d7.")),
]

HEAT_NEW_ASKS = [
    ask("One cup of tea is hot, one is cold. What is different about the water particles in the hot one?", "They move faster on average", "That is what hot means: more jiggling.",
        ("They are bigger", "Heat does not blow up a particle."), ("They are the only ones that move", "In cold water they still move, only slower."), ("There are fewer cold ones mixed in", "There are no cold particles, only slower ones.")),
    ask("You hold an ice cube and your hand gets cold. What moves?", "Heat goes from the hand into the ice", "The fast particles of the hand bump into the slow ones of the ice and lose speed.",
        ("Cold goes from the ice into the hand", "Cold is no stuff that can move."), ("Heat goes from the ice into the hand", "Then the hand would get warmer."), ("Nothing, it only feels cold", "The ice melts, so it gets energy from somewhere.")),
    ask("You mixed hot and cold water and it is lukewarm. Why does it never sort itself back into hot and cold?", "Spread out has far more ways than sorted", "Every bump mixes, and a sorted way is one in more ways than you can count.",
        ("The particles have stopped", "They never stop moving."), ("The energy is used up", "It is all still there."), ("The fast ones got heavy", "A particle keeps its weight.")),
]
HEAT_ASKS = [
    ask("Cold tea stands in a warm room. Suppose heat went from the tea into the room, so the tea got even colder. Would that break the first law?", "No, the energy still adds up", "The room would gain exactly what the tea loses. So the first law can not be what forbids it.",
        ("Yes, the tea would lose energy", "Look where that energy would go."), ("Yes, heat would come from nothing", "It would come out of the tea."), ("No, because the cup is too small", "The first law does not care about the size.")),
    ask("Same model, 3 atoms on each side, but only 1 packet of energy. How many ways are there with it on the left, and with it on the right?", "3 and 3", "With one packet no side wins. Only many packets and atoms make the spread ways win by so much.",
        ("1 and 1", "It can sit on any atom of that side."), ("28 and 100", "Those are the numbers for 6 packets."), ("6 and 0", "Both sides have the same number of atoms.")),
    ask("300 joules flow from a thing at 600 kelvin to one at 300 kelvin. How does the total entropy change?", "Plus 0.5 joules per kelvin", "The hot side loses 300 / 600 = 0.5 and the cold side gains 300 / 300 = 1.",
        ("Not at all, the energy is the same", "Divide by the temperature of each side."), ("Minus 0.5 joules per kelvin", "That is only the hot side."), ("Plus 1.5 joules per kelvin", "One of the two sides loses entropy.")),
]


BLOCK_FAST_ASKS = [
    ask("You planned the red-white edge and the back pair. Which two pieces do you follow in your head while you turn?", "The red-green edge and the white-red-green corner", "They are the front pair, the only part of the block that is still missing.",
        ("The red-blue edge and the white-red-blue corner", "That is the back pair, already in your plan."), ("The orange-white and orange-green edges", "They belong to the second block."), ("The four yellow corners", "They come after both blocks.")),
    ask("Only the red-white edge stands. Your back pair needs a B turn. Is that fine?", "Yes, B does not touch that edge", "The edge sits between the front and the back, so only L and D can move it.",
        ("No, B takes the edge away", "B turns the blue side. The edge is not on it."), ("Only as B2", "Look which pieces the blue side holds."), ("Only after an L turn", "L would move the edge itself.")),
    ask("The red-white edge and the back pair stand. Which turn breaks them?", "B", "The back pair sits on the blue side, so B carries it away.",
        ("F", "The green side holds only the place of the front pair."), ("r", "It turns the right side and the middle slice."), ("M", "The middle slice is beside the block, not in it.")),
    ask("You built the front pair first. Which turn is still free for the back pair?", "B", "The front pair and the red-white edge are not on the blue side.",
        ("F", "The front pair sits on the green side."), ("L", "It turns the whole left side, with all you have."), ("D", "It turns the red-white edge away.")),
    ask("In four of five mixes you lose the front pair while you turn. What do you train?", "Follow that pair in slow turns, with no clock", "You lose it with your eyes, not with your hands.",
        ("Turn faster", "Then there is even less time to see it."), ("Plan only the red-white edge", "That makes the plan shorter, and the pair is lost sooner."), ("Learn more turns for the corners", "That is a later part of the solve.")),
]
ROUX_FAST_ASKS = [
    ask("Your red-white edge and back pair take 8 turns, then you stop for 2 seconds. What do you change first?", "Know where the front pair is before you turn", "The stop comes from searching. A plan takes it away.",
        ("Do the 8 turns faster", "The stop stays just as long."), ("Skip the look before the solve", "Then you have to search even more."), ("Build the orange side first", "The search for the next pair stays.")),
    ask("Both blocks stand. Which turns leave both alone?", "Only M and U", "The middle slice and the top hold no piece of a block.",
        ("R and U", "R turns the second block."), ("r and M", "r takes the right side along."), ("F and U", "F takes the front of both blocks along.")),
    ask("Two yellow tops lie on the right. Both left corners show yellow to the left. What do you do?", "F R U R' U' F'", "Yellow twice to the left is the case for this one. All four corners turn up at once.",
        ("R U R' U' R' F R F'", "That one is for yellow to the front and to the back."), ("R U R' U R U2 R'", "That is Sune. It does not finish this case in one go."), ("M U M", "It moves no corner at all.")),
    ask("You count 3 flipped edges among the last six. What does that tell you?", "You counted wrong", "Turns always flip an even number, so 3 can not happen on a cube that was put together right.",
        ("It is the arrow, do M U M", "The arrow has four: three on top and one below."), ("Do U and count again", "U flips no edge, so the number stays the same."), ("The corners are wrong", "Corners do not change this count.")),
    ask("All edges are good. Red-yellow and orange-yellow are both below, one in front and one behind. What brings them up?", "M2", "M2 takes both to the top and keeps all edges good. One turn of U then brings them home.",
        ("M", "A single M leaves one of them below."), ("U2", "It turns only the top, and they are below."), ("M'", "A single M' leaves one of them below.")),
    ask("Only the last four edges are left. Which turn do you never need?", "A single U", "It would take the red-yellow and orange-yellow edges out of their places. U2 between M turns is enough.",
        ("U2", "It stands between the M turns in most cases."), ("M'", "Many cases need it."), ("M2", "One case is even M2 alone.")),
]
FRIDGE_NEW_ASKS = [
    ask("You put warm soup in the refrigerator. What happens to its heat?", "It ends up in the kitchen", "The refrigerator carries it from the inside to the outside.",
        ("The cold destroys it", "Heat does not vanish. It goes somewhere."), ("It stays inside for ever", "Then the inside would get warmer and warmer."), ("It turns into cold", "There is no such stuff as cold.")),
    ask("You put a drop of hand gel on your skin. It dries and feels cold. Why?", "It takes heat from your skin", "It evaporates, and it needs heat for that.",
        ("It brings cold into your skin", "Only heat moves."), ("It was in a refrigerator", "It feels cold at room temperature too."), ("It keeps the air away", "Then it would not dry.")),
    ask("The compressor breaks. The light still works. What happens to the food?", "It slowly gets as warm as the kitchen", "Nothing carries the heat out any more, and a little always leaks in.",
        ("It stays cold", "Heat always leaks in through the walls."), ("It freezes", "For that even more heat would have to leave."), ("It gets hotter than the kitchen", "Heat stops flowing in when both are equally warm.")),
    ask("Somebody builds a refrigerator into a tight cupboard, with no air at the back. What happens?", "It cools worse and runs longer", "The pipes can not get rid of their heat.",
        ("It cools better", "The heat has nowhere to go."), ("Nothing changes", "The kitchen air has to carry the heat away."), ("It needs less electricity", "It has to work harder.")),
    ask("What if the thin tube were as wide as all the other pipes?", "The pressure would not drop, so it would not get cold", "The liquid only gets that cold when the pressure falls.",
        ("It would cool twice as well", "More flow does not help without the drop."), ("The liquid would turn into ice", "It would stay a warm liquid."), ("The compressor could be left out", "Something still has to push the stuff round.")),
    ask("It is hot. You leave the refrigerator door open to cool the kitchen. What happens in the end?", "The kitchen gets warmer", "All heat from inside comes out at the back, plus the electricity.",
        ("The kitchen gets colder", "The heat only goes round in the same room."), ("Nothing changes", "Think of the electricity that goes in."), ("Only the floor gets warmer", "The heat spreads in the whole kitchen.")),
]
FRIDGE_ASKS = [
    ask("The pressure in the cold pipes goes up a little. What happens to the temperature at which the isobutane boils there?", "It goes up", "More pressure means a higher boiling point. So the pipes get less cold.",
        ("It goes down", "Compare -12 degrees at normal pressure with 40 degrees at 5.3 bar."), ("It stays the same", "Only at a fixed pressure is the boiling point fixed."), ("It no longer boils", "It does, only at another temperature.")),
    ask("About how much heat do 10 grams of isobutane take in when they evaporate?", "3650 joules", "10 times 365. The same heat would warm 10 grams of water by about 87 degrees.",
        ("365 joules", "That is for one gram."), ("42 joules", "That warms 10 grams of water by one degree."), ("36.5 joules", "Multiply by the grams, do not divide.")),
    ask("The liquid gets cold behind the throttle, but gives no heat to anything outside. Where does the heat go?", "Into the part that evaporates", "That part needs heat to become gas and takes it from the rest.",
        ("Into the compressor", "That one sits at another place in the loop."), ("It is destroyed", "The energy has to add up."), ("Into the food", "The food gives heat to the pipes, later in the loop.")),
    ask("A refrigerator takes 300 joules from the food and uses 100 joules of work. What goes into the kitchen, and what is the COP?", "400 joules, COP 3", "300 + 100 = 400, and 300 / 100 = 3.",
        ("300 joules, COP 3", "The work ends up in the kitchen too."), ("200 joules, COP 2", "The work is added, not taken away."), ("400 joules, COP 4", "The COP counts the heat taken from inside.")),
    ask("A freezer keeps -18 degrees C (255 K) in a kitchen of 25 degrees C (298 K). What is its best possible COP?", "About 6", "255 / (298 - 255) = 255 / 43, about 5.9. Colder inside means a lower limit.",
        ("About 14", "That is the limit for 5 degrees inside."), ("About 0.7", "Use kelvin above the line and below it."), ("There is no limit", "The second law sets one.")),
]


def cards(*rows):
    return {"tool": {"type": "flash", "cards": [dict(zip(("front", "back", "trick"), r)) for r in rows]}}


GUITAR_CARDS = [
    cards(("Em: where is the middle finger?", "String 5, fret 2", "Middle finger, second thickest string."), ("Em: where is the ring finger?", "String 4, fret 2", "Right below the middle finger, same fret."),
          ("Em: which strings do you strum?", "All six", "E for everything."), ("Which string is string 1?", "The thinnest one", "One is thin, like the number 1.")),
    cards(("C: where is the index finger?", "String 2, fret 1", "Index is first, so fret 1."), ("C: where is the middle finger?", "String 4, fret 2", "Middle is second, so fret 2."),
          ("C: where is the ring finger?", "String 5, fret 3", "Ring is third, so fret 3."), ("C: which string stays silent?", "String 6", "C skips the thickest one.")),
    cards(("G: where is the index finger?", "String 5, fret 2", "Where the middle finger sits in Em."), ("G: where is the middle finger?", "String 6, fret 3", "It reaches for the thickest string."),
          ("G: where is the ring finger?", "String 1, fret 3", "It reaches for the thinnest string."), ("G: which strings do you strum?", "All six", "G is greedy: it takes them all.")),
    cards(("D: where is the index finger?", "String 3, fret 2", "Index is on 3, the highest number of the three."), ("D: where is the middle finger?", "String 1, fret 2", "The middle finger gets the thinnest string."),
          ("D: where is the ring finger?", "String 2, fret 3", "The tip of the little triangle."), ("D: where does the strum start?", "At string 4", "D is the fourth letter: start at 4.")),
    cards(("The loop: which chord is first?", "G", "G for go."), ("The loop: what comes after G?", "D", "Go Down."), ("The loop: what comes after D?", "Em", "Go Down Every."), ("The loop: what comes after Em?", "C", "Go Down Every Cave.")),
]
PIANO_CARDS = [
    cards(("Which finger is number 1?", "The thumb", "Count from the thumb."), ("The C chord: which three keys?", "C, E and G", "Take one, skip one."), ("Which fingers play the C chord?", "1, 3 and 5", "The odd ones."), ("Where is C?", "Left of two black keys", "Two black keys look like chopsticks: C is left of them.")),
    cards(("The G chord: which three keys?", "G, B and D", "Good Boys Dance."), ("From C to G: which way does the hand go?", "To the left", "G waits below middle C."), ("Which key is in both C and G?", "G", "It ends one chord and starts the other."), ("What stays the same in the hand?", "Its shape", "Move the hand like a stamp.")),
    cards(("The Am chord: which three keys?", "A, C and E", "It spells ACE."), ("What does the small m mean?", "Minor", "m for moody."), ("Which two keys are in both C and Am?", "C and E", "Only G and A swap."), ("Where is the thumb in Am?", "On A", "The letter names the thumb key.")),
    cards(("The F chord: which three keys?", "F, A and C", "The start of FACE, without the E."), ("Where is F?", "Left of three black keys", "Three black keys look like a fork: F is left of it."), ("Which key is in both F and C?", "C", "It is the top of F and the bottom of C."), ("Where is the thumb in F?", "On F", "The letter names the thumb key.")),
    cards(("The loop: which chord is first?", "C", "C for Can."), ("The loop: what comes after C?", "G", "Can Goats."), ("The loop: what comes after G?", "Am", "Can Goats Always."), ("The loop: what comes after Am?", "F", "Can Goats Always Fly?")),
]


def frets(*chords):
    return {"tool": {"type": "fretboard", "instrument": "guitar", "chords": list(chords)}}


HAND = {"C": ["C4", "E4", "G4"], "G": ["G3", "B3", "D4"], "Am": ["A3", "C4", "E4"], "F": ["F3", "A3", "C4"]}


def keys(*names):
    return {"tool": {"type": "piano", "chords": [HAND[n] for n in names]} if len(names) > 1 else {"type": "piano", "notes": HAND[names[0]], "how": "together", "fingers": [1, 3, 5]}}


OTHER = ["minor", "major", "seventh", "sevenths", "7th", "7", "jazz", "blues", "gospel", "barre", "bar", "power", "ukulele", "bass", "sharp", "flat", "inversion", "inversions", "left hand", "em", "dm", "bm", "cm", "gm", "fm", "progression", "theory"]


def asked(shows, asks):
    assert len(shows) == len(asks)
    return [{**s, **a} for s, a in zip(shows, asks)]


def diagram(layout, things, *flows):
    """things: (id, emoji, name, what it does). flows: (from, to, words)."""
    return {"tool": {"type": "diagram", "layout": layout, "things": [dict(zip(("id", "icon", "label", "tell"), t)) for t in things], "flows": [dict(zip(("from", "to", "label"), f)) for f in flows]}}


# Drawn by hand: the AI made a gas under a free lid and asked for more pressure, which no learner can reach.
FRIDGE_NEW_SHOWS = [
    diagram("chain", [("food", "🍎", "Food inside", "loses heat, so it gets cold"), ("fridge", "🧊", "Refrigerator", "carries the heat out"), ("kitchen", "🏠", "Kitchen", "gets the heat")], ("food", "fridge", "heat"), ("fridge", "kitchen", "heat")),
    diagram("chain", [("air", "🍎", "Food and air", "give heat away"), ("liquid", "💧", "Cold liquid", "takes the heat and evaporates"), ("gas", "💨", "Gas", "carries the heat along")], ("air", "liquid", "heat"), ("liquid", "gas", "evaporates")),
    {"tool": {"type": "piston", "scene": "piston", "hold": "heat", "goals": [{"say": "Squeeze the gas until it is hotter than 100 °C", "when": "T > 373"}]}},
    diagram("hub", [("pipes", "🔥", "Warm pipes", "let the heat out"), ("gas", "💨", "Hot gas", "comes from the compressor"), ("kitchen", "🏠", "Kitchen air", "takes the heat"), ("liquid", "💧", "Liquid", "what the gas becomes when it loses its heat")], ("gas", "pipes", "flows in"), ("pipes", "kitchen", "heat"), ("pipes", "liquid", "turns liquid")),
    diagram("chain", [("liquid", "💧", "Warm liquid", "under high pressure"), ("tube", "🧵", "Thin tube", "lets only a little through, so the pressure drops behind it"), ("cold", "❄️", "Very cold mix", "a part evaporates and cools the rest")], ("liquid", "tube", "high pressure"), ("tube", "cold", "low pressure")),
    diagram("cycle", [("inside", "❄️", "Cold pipes inside", "liquid evaporates and takes heat from the food"), ("pump", "⚙️", "Compressor", "squeezes the gas, so it gets hot"), ("outside", "🔥", "Warm pipes outside", "give the heat to the kitchen"), ("tube", "🧵", "Thin tube", "drops the pressure, so it gets very cold")], ("inside", "pump", "gas"), ("pump", "outside", "hot gas"), ("outside", "tube", "liquid"), ("tube", "inside", "cold mix")),
]
FRIDGE_SHOWS = [
    diagram("hub", [("iso", "💧", "Isobutane", "one stuff, two boiling points"), ("low", "❄️", "1 bar", "boils at about -12 °C, colder than the food"), ("high", "🔥", "5.3 bar", "boils at about 40 °C, warmer than the kitchen")], ("iso", "low", "-12 °C"), ("iso", "high", "40 °C")),
    diagram("chain", [("air", "🍎", "Food and air", "give the heat"), ("liquid", "💧", "Liquid isobutane", "evaporates and stays at nearly the same temperature"), ("gas", "💨", "Isobutane gas", "carries about 365 joules in each gram")], ("air", "liquid", "heat"), ("liquid", "gas", "365 J per gram")),
    diagram("cycle", [("inside", "❄️", "Evaporator", "low pressure: takes heat from inside"), ("pump", "⚙️", "Compressor", "puts in work, up to the high pressure"), ("outside", "🔥", "Condenser", "high pressure: gives heat to the kitchen"), ("tube", "🧵", "Throttle", "back to the low pressure, without heat or work")], ("inside", "pump", "cold gas"), ("pump", "outside", "hot gas"), ("outside", "tube", "warm liquid"), ("tube", "inside", "-20 °C mix")),
    diagram("hub", [("fridge", "🧊", "Refrigerator", "in = out: 200 + 80 = 280"), ("food", "🍎", "Inside", "gives 200 joules"), ("work", "⚡", "Compressor", "puts in 80 joules of work"), ("kitchen", "🏠", "Kitchen", "gets 280 joules")], ("food", "fridge", "200 J"), ("work", "fridge", "80 J"), ("fridge", "kitchen", "280 J")),
    diagram("chain", [("cold", "❄️", "Inside: 278 K", "5 °C"), ("limit", "⚖️", "Best COP: 14", "278 divided by the gap of 20"), ("warm", "🏠", "Kitchen: 298 K", "25 °C. A warmer kitchen makes the gap bigger")], ("cold", "limit", "heat"), ("limit", "warm", "heat + work")),
]


PROJECTS = [
    {"name": "Origami crane", "kinds": ["physical", "creative"], "but": [], "names": [["origami", "crane"], ["origami", "cranes"], ["paper crane"], ["paper cranes"], ["fold a crane"]], "levels": None, "stages": NEW, "facts": CRANE,
     "parts": ["Crease the square", "Square base", "Kite folds", "Petal fold", "The other side: bird base", "Thin legs", "Neck, tail and head", "Wings, and the crane is done"],
     "show": asked([{"fold": f"crane-{n}"} for n in range(1, 9)], CRANE_ASKS)},
    {"name": "Faster Roux first block", "kinds": ["strategy"], "whole": True, "but": ["second block", "2nd block", "sune", "cmll", "corners"], "names": [["roux", "first block"], ["roux", "1st block"], ["roux", "block building"]], "levels": ["intermediate", "advanced"], "stages": ["intermediate", "advanced"], "facts": BLOCK_FAST,
     "parts": ["All five pieces in one look", "Six free turns for the back pair", "The front pair with F", "Or the front pair first", "Five mixes with closed eyes"],
     "show": asked([cube("left", **LEFT), cube("backL", "U2 L U L'", **LEFT), cube("left", "F'", **LEFT), cube("left", "U2 L U L'", **LEFT), cube("left", **LEFT)], BLOCK_FAST_ASKS)},
    {"name": "Faster Roux", "kinds": ["strategy"], "whole": True, "but": ["first block", "1st block", "block building", "second block", "2nd block", "sune", "cmll", "coll", "lse", "last six", "last 6", "eolr", "corners", "edges"], "names": [["roux"]], "levels": ["intermediate", "advanced"], "stages": ["intermediate", "advanced"], "facts": ROUX_FAST,
     "parts": ["First block with a plan", "Second block without a stop", "Corners in one look", "Flipped edges with M U M", "Red-yellow and orange-yellow home", "The last four in one go"],
     "show": asked([cube("left", "U' L' U L", **LEFT), cube("blocks", "U' R U R'"), cube("hats", "F R U R' U' F'"), cube("all", "M' U M"), cube("sides", "M2 U'"), cube("all", "M' U2 M U2")], ROUX_FAST_ASKS)},
    {"name": "Roux first block", "kinds": ["strategy"], "but": [], "names": [["roux", "first block"], ["roux", "1st block"], ["roux", "block building"]], "levels": None, "stages": ["beginner"], "facts": BLOCK,
     "parts": ["Hold the cube and see the brick", "The red-white edge", "The back pair", "The front pair", "The whole first block from a scramble"],
     "show": asked([cube("left", **LEFT), cube("spineL", "L2", **LEFT), cube("backL", "U2 L U L'", **LEFT), cube("left", "U' L' U L", **LEFT), cube("left", **LEFT)], BLOCK_ASKS)},
    {"name": "Roux method", "kinds": ["strategy"], "but": ["second block", "2nd block", "sune", "cmll", "coll", "lse", "last six", "last 6", "eolr", "corners", "edges"], "names": [["roux"]], "levels": None, "stages": ["beginner"], "facts": ROUX,
     "parts": ["First block on the left", "Second block on the right", "Yellow corners up with Sune", "Top corners in order", "Good and flipped edges", "Red-yellow and orange-yellow edges", "The last four edges", "A whole solve alone"],
     "show": asked([cube("left", "U' L' U L", **LEFT), cube("blocks", "U' R U R'"), cube("hats", "R U R' U R U2 R'"), cube("corners", "R U R' F' R U R' U' R' F R2 U' R' U'"), cube("corners"), cube("sides", "M2 U'"), cube("all", "M2 U2 M2 U2"), cube("all")], ROUX_ASKS)},
    {"name": "First guitar chords", "kinds": ["music"], "whole": True, "but": OTHER, "names": [["guitar", "chords"]], "levels": ["beginner"], "stages": ["beginner"], "facts": GUITAR,
     "parts": ["Em, with two fingers", "C, and the change from Em", "G", "D", "The loop: G, D, Em, C"],
     "show": asked([frets("Em"), frets("Em", "C"), frets("G"), frets("D"), frets("G", "D", "Em", "C")], GUITAR_ASKS), "cards": GUITAR_CARDS},
    {"name": "Piano chords for a pop song", "kinds": ["music"], "whole": True, "but": OTHER, "names": [["piano", "chords"], ["keyboard", "chords"]], "levels": ["beginner"], "stages": ["beginner"], "facts": PIANO,
     "parts": ["C", "From C to G", "Am", "F", "The loop: C, G, Am, F"],
     "show": asked([keys("C"), keys("C", "G"), keys("Am"), keys("F"), keys("C", "G", "Am", "F")], PIANO_ASKS), "cards": PIANO_CARDS},
    *({"name": "Chess tactics", "kinds": ["strategy"], "but": ["fork", "pin", "skewer", "back rank", "mate"], "most": most, "names": [["chess", w] for w in ("tactic", "tactics", "fork", "forks", "pin", "pins", "skewer", "skewers")], "levels": levels, "stages": levels, "facts": tactics(who), "parts": [r[1][0].upper() + r[1][1:] for r in TACTIC_ROWS if r[0] == who], "show": [], "asks": TACTIC_ASKS if who == "strong" else []}
      for who, levels, most in (("new", ["beginner"], 8), ("strong", ["intermediate", "advanced"], 7))),
    *({"name": "Why heat flows", "kinds": ["knowledge"], "whole": True, "but": ["pump", "exchanger", "exchangers", "equation", "radiation", "conduction", "convection", "fridge", "refrigerator", "engine", "sink", "earth", "body"], "names": [["heat", "hot", "cold"], ["heat", "hot to cold"], ["why heat flows"], ["why does heat flow"]], "levels": levels, "stages": levels, "facts": facts, "parts": parts, "show": [], "asks": asks}
      for levels, facts, asks, parts in ((["beginner"], HEAT_NEW, HEAT_NEW_ASKS, ["What hot means for the particles", "Fast bumps into slow", "Why it never goes back"]), (["intermediate", "advanced"], HEAT, HEAT_ASKS, ["The first law does not choose a direction", "Count the ways", "Entropy adds it up"]))),
    *({"name": "How a refrigerator works", "kinds": ["knowledge"], "whole": True, "but": ["repair", "fix", "clean", "buy", "sell", "smell", "organize", "store", "build", "draw", "absorption", "peltier", "magnet", "magnets"], "names": [[w, x] for w in ("fridge", "fridges", "refrigerator", "refrigerators") for x in ("work", "works", "cold", "cool", "cools")], "levels": levels, "stages": levels, "facts": facts, "parts": parts, "show": asked(shows, asks), "drawn": ["visual"], "asks": asks}
      for levels, facts, shows, asks, parts in ((["beginner"], FRIDGE_NEW, FRIDGE_NEW_SHOWS, FRIDGE_NEW_ASKS, ["It moves heat", "Evaporating takes heat", "The compressor squeezes", "The warm pipes outside", "The thin tube", "The whole loop"]), (["intermediate", "advanced"], FRIDGE, FRIDGE_SHOWS, FRIDGE_ASKS, ["Pressure sets the boiling point", "Heat travels in the evaporating", "Two pressures: compressor and throttle", "The energy adds up", "The best possible COP"]))),
]
