// Client B's kitchenette in house terms (goldens/kitchens, base v8 r2 r3 and upper v8 r2 r3), shared by the tests.
// Dave's 10 Dec answers: pairs only over 30 (his 27-1/2 pair is a single door here), handles a kitchen's way (R38), no
// handles on mesh (R13), his fridge on the floor in its enclosure (his bay as built). Shop numbers are literals (HANDOFF 8.3).

/** His base: 144 x 24 x 36, an open back; bays 18-1/2 fridge, 27-1/2 door, 34 drawers 6-1/2 / 9-1/2 / 13, 48 pair. */
export const CLIENT_B_BASE = { W: 144, D: 24, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5",
  side_panels: "hrpo", back: "open", dividers: true, kitchen: "base",
  bays: [
    { w: 18.5, appliance: { kind: "fridge", w: 15.75, h: 33.5, on_floor: true, enclosure: true } },
    { w: 27.5, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 28 }] }, shelves: [18.8098] },
    { w: 34, drawers: { faces: [6.5, 9.5, 13], fill: "hrpo" } },
    { w: 48, door: { pair: true, boxes: [{ fill: "hrpo", h: 28 }] }, shelves: [18.8098] },
  ] };

/** His upper (one of two the same), on the case datum: 36 x 23 x 37-1/2 (36 legs, a 1-1/2 top), one 26 bay, a mesh door, two shelves. */
export const CLIENT_B_UPPER = { W: 36, D: 23, H: 37.5, finish: "raw-permalac", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5",
  side_panels: "hrpo", back: "closed", dividers: false, kitchen: "upper",
  bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "mesh", h: 31.5 }] }, shelves: [13.0598, 24.0598] }] };

/**
 * His island v5 (released 11/30), on the case datum: 72 x 30 x 36 on R56's island casters, no toe (Client B kitchen 9), its back framed
 * like the HRPO sides (Client B kitchen 8); bays 18, 22, 18 behind dividers, a shelf in each, its top 20.0598 up (his ledgers 19 to 20).
 * Each door's box fills its tube frame (27.795 - 2). His 22 bay is a pair of 11s; pairs only over 30 (Client B kitchen 4): one door here,
 * hinged left as the base's 27-1/2 door. His river top waits (Client B kitchen 10): the house top is one walnut butcher block.
 */
const islandDoor = (hinge: "L" | "R") => ({ hinge, boxes: [{ fill: "hrpo", h: 25.795 }] });
export const CLIENT_B_ISLAND = { W: 72, D: 30, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5",
  side_panels: "hrpo", back: "framed", dividers: true, kitchen: "base", casters: "weibida",
  bays: [
    { w: 18, door: islandDoor("L"), shelves: [20.0598] },
    { w: 22, door: islandDoor("L"), shelves: [20.0598] },
    { w: 18, door: islandDoor("R"), shelves: [20.0598] },
  ] };
