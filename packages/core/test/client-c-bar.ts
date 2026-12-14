// Client C's wet bar v8 as Ivaldi builds it (Dave, 2026-12-10): her three choices on, her XO fridge and Summit freezer
// on the room floor, one mesh door over the sink bay. Shared by core bar-client-c.test.ts and geom bar-checks.test.ts.
export const CLIENT_C = {
  W: 82, D: 30, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed", dividers: true, top_flush_ends: true, no_toe: true,
  bays: [
    { w: 24.5, appliance: { kind: "fridge", model: "XO XOU24BCGSX", w: 24, h: 34.25, on_floor: true } },
    { w: 25, door: { hinge: "R", boxes: [{ fill: "mesh", h: 30 }], handle: "none" } },
    { w: 24.5, appliance: { kind: "freezer", model: "Summit", w: 23.625, h: 34, on_floor: true } },
  ],
};
