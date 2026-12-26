// What a person reads while Ivaldi CAD is still starting: in the black window, and on its page when that is opened too soon.
let what = "its own program files";

export const waitsFor = (now) => { what = now; };
export const startingWords = () => `Ivaldi CAD is still starting. It is waiting for ${what}.`;

/** Says so in the window once the start takes longer than 3 s, and every 5 s after that. Answers with what ends it. */
export function sayWhileStarting() {
  // performance.now() counts from the start of this program, so what was slow before this line counts too.
  let timer = setTimeout(function say() {
    console.log(`${startingWords()} ${Math.round(performance.now() / 1000)} seconds so far.`);
    timer = setTimeout(say, 5000);
  }, Math.max(0, 3000 - performance.now()));
  return () => clearTimeout(timer);
}
