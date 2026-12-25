// The rules both screens draw a member and a frame by (member.ts; step S4, piece A3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cutList, SCHEMA } from "@gerarden-cad/core";
import { memberFrame, type Drawn, type DrawnMember } from "@gerarden-cad/core/drawn";
import { cutListCSV } from "@gerarden-cad/shop";
import { FRAME, frameTubes, landed, LENGTH, MEMBER, memberProblem, newFrame, newMember, offFace, stepped, travel, typeBox, type MemberEd, type P3 } from "../src/member.ts";
import { buildModel } from "../src/model.ts";

const sizes: Record<string, number> = { Deck: 20 };
/** The design's named sizes put in, as the app does it: here a size is a name, or the name with something added. */
const size = (v: number | string) => (typeof v === "number" ? v : v.replace(/[()]/g, "").split(/ (?=[+-] )/).reduce((n, x) => n + (/^[+-] /.test(x) ? Number(x.replace(" ", "")) : sizes[x] ?? NaN), 0));
const resolve = ((ds: Drawn[]) => ds.map((d) => (d.kind === "member" ? { ...d, from: d.from.map(size), to: d.to.map(size) } : d))) as Parameters<typeof MEMBER.wrong>[1];
const ed = (item: DrawnMember, more: Partial<MemberEd> = {}): MemberEd => ({ item, orig: null, start: item, typed: {}, bad: {}, ...more }) as MemberEd;
const member = (name: string, from: P3, to: P3, stock = "tube 1x1 16ga"): DrawnMember => ({ kind: "member", name, stock, from, to });

test("a member longer than the stick it is cut from is refused as the saw list refuses it, and so is a frame with such a tube", () => {
  const long = (n: number) => memberProblem(member("Long", [0, 0, 0.5], [n, 0, 0.5]), [], resolve);
  assert.equal(long(200), "");
  assert.match(long(300), /^"Long": at 300 long it is longer than 1x1 tube comes; that is cut from \d+ lengths\.$/);
  assert.match(FRAME.wrong({ ...newFrame(1, 0), w: 300 }, resolve), /longer than/);
});

test("a length moves only what lies along the member: a start that is a named size carries the far end with it", () => {
  const up = { ...member("Post", [2, 2, 0], [2, 2, 30]), from: [2, 2, "Deck"] } as unknown as DrawnMember, e = ed(up);
  const at = typeBox(MEMBER, e, LENGTH, "12", e, resolve).item;
  assert.deepEqual(at.to, [2, 2, "(Deck) + 12"]);
  assert.equal(memberFrame(resolve([at])[0] as DrawnMember).length, 12);
});

test("a click puts an end: on the ground it rests there, a tube that stands starts on it, and one that butts a face runs dead straight", () => {
  const start = ed(newMember(1, 0), { aim: "from", fresh: true }), ground = { p: [10, -8, 0] as P3, ground: true, says: "" };
  const lying = landed(start, "from", ground, [], resolve);
  assert.deepEqual([lying.from, lying.to], [[10, -8, 0.5], [34, -8, 0.5]], "its middle is half of 1 in up");
  const second = ed(lying, { aim: "to", first: ground, fresh: true });
  assert.deepEqual(landed(second, "to", { p: [10, -8, 14], axis: 2, says: "" }, [], resolve).from, [10, -8, 0]);
  const post = member("Post", [2, 2, 0], [2, 2, 30], "tube 2x2 11ga"), on = { name: "Post", how: "face" as const };
  const first = { p: offFace([3, 2.0001, 20], [1, 0, 0]), on, says: "" }, from = landed(start, "from", first, [post], resolve);
  const rail = landed(ed(from, { aim: "to", first, fresh: true }), "to", { p: [39, 2.0001, 20], axis: 0, says: "" }, [post], resolve);
  assert.equal(rail.from[0], 3, "against the face of the post");
  assert.deepEqual(rail.to.slice(1), rail.from.slice(1), "straight along X");
});

test("what the old screen did is one step of the same Undo, and nothing waits for a click after it", () => {
  const was = ed(newMember(1, 0), { aim: "from", fresh: true }), now = stepped({ ...was, item: { ...was.item, turn: 90 } } as MemberEd, was);
  assert.deepEqual([now.aim, now.fresh, now.past?.length], [undefined, undefined, 1]);
  const back = travel<DrawnMember, MemberEd>(now, "past");
  assert.equal(back.item.turn, undefined); assert.equal(travel<DrawnMember, MemberEd>(back, "ahead").item.turn, 90);
});

test("a frame can be drawn in a design with named sizes", () => {
  const live = { ...member("Live", [0, 0, 0], [0, 0, 0]), from: [0, 0, "Deck"], to: [9, 0, "Deck"] } as unknown as DrawnMember;
  assert.deepEqual(frameTubes(newFrame(1, 20), [live], resolve).ms.map((m) => m.name), ["Frame 1 Bottom", "Frame 1 Top", "Frame 1 Left", "Frame 1 Right"]);
});

test("E15: the same members and frame give the same cut list 20 times over", () => {
  const drawn = [member("Rail", [3, 2, 20], [39, 2, 20]), member("Twin", [3, 9, 20], [39, 9, 20]), ...frameTubes(newFrame(1, 40), [], resolve).ms];
  const list = () => cutListCSV(cutList(buildModel({ schema: SCHEMA, customer: "Shop Stock", job: "Same", item: "Same", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: structuredClone(drawn) } as unknown as Parameters<typeof buildModel>[0]).parts));
  const first = list();
  assert.match(first, /24/);
  for (let i = 0; i < 20; i++) assert.equal(list(), first);
});
