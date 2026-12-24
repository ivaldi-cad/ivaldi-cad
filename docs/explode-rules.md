# How a piece comes apart

The rules for steps 10.2 to 10.2d. Dave coached most of these into our other design programs already, so nobody makes him teach them again. Dave, 24 Dec 2026: "There can't be collisions either, because sometimes it'll also push parts through geometry that doesn't make any sense. The whole thing should explode in reverse order of how it would be assembled, and it should assemble as it would be assembled." X13 and X14 are his helper's additions, for him to correct.

One row, one test, with its number first in the title (`X03: ...`). When Dave corrects something, it becomes a new row and a test before the fix.

| Rule | What it means | How the test sees it |
| --- | --- | --- |
| X01 One build order | Each design has one build order. Assemble plays it forward, Explode plays the same thing backward, and the step numbers on the drawing follow it. Nothing moves until what holds it is off: hardware first, then what it held. A step a piece does not have is skipped | Each part's joints are all free before it starts to move. Every frame of Assemble is the same frame of Explode, read backward. The drawing's numbers match the order |
| X02 Direction | Straight, along the way the joint lets it go: a bolt along its axis, out the side its head is on, a tab out of its slot, a half lap the way it opens. Never out from the centre, never all at once | Every move is one straight line along a way its joint is free. A bolt or nut never passes through the plate it clamps |
| X03 Speed | One speed for everything on screen. Time follows distance, with a short floor so a tiny move does not pop. If the whole run is too long, everything speeds up by the same amount | Inches a second at 101 points: the same for every part on the move, the short start and stop aside |
| X04 Distance | Clear of its neighbour, plus an even gap you can see, for small parts too. Same parts, same gap. The bolts of one joint move as one group | Gaps measured at the end. Two of the same part, the same gap |
| X05 No collisions | No part goes through another at any point, both ways: every part against every other, moving or not, hardware included | The real shapes, never only boxes: a bolt sits inside its hole's box and must still pass. Every pair at 101 slider points, on every template and on parts drawn from scratch. Two parts that are clear stay clear. Two that are joined only ever come apart. The test catches a crossing planted on purpose, and passes a bolt drawn out of its own hole |
| X06 In view | The camera keeps the whole thing in view, and nothing goes under a button. It keeps the person's own angle, zoom and pan | At every 5 percent, 390 and 1366 wide |
| X07 From the joints | The order and the direction come from the joints and contact, never from names. Where Ivaldi cannot tell, it says so and lets the person set it | Rename every part: the same answer. A piece it cannot work out names the part |
| X08 Yours to change | A person changes order, direction and distance by dragging, and it stays when a size changes | Change, resize, save, reopen |
| X09 One plan | The screen, the drawing, the numbers and the film use the same build order and the same moves | One function gives it to all of them |
| X10 It really plays | It moves smoothly even when Windows is set to reduce motion, because the person asked for it. It never jumps, never goes backwards, and Assemble ends exactly where it began | Every frame recorded with reduced motion on |
| X11 The hand wins | Pressing the button while it plays stops it there. Touching the slider stops it too, and the slider does not jump | A real pointer, in a browser |
| X12 It says what it is doing | The name of the step, as it happens: "3 of 6: the top lifts off" | The words on screen match the plan |
| X13 No way out, say so | When no straight path gets a part out, it is not pushed through. The take-apart stops there and names the part and what blocks it. The piece may be impossible to put together as drawn, and the shop wants to know before it cuts | A part closed in on purpose: it stays put, and both names are given, on screen and by command |
| X14 Welded parts move as one | On an assembly sheet a weldment is one piece. The weld sheet is where its parts come apart | A welded frame keeps its shape at every point of the assembly run, and comes apart on the weld sheet |

The first speeds, the lead's pick until Dave has watched the clip: no move shorter than a quarter of a second, and the whole run no longer than 12 seconds. If the two do not go together, the quarter second wins and the run is a little longer.
