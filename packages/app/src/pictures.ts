// A saved version's approval pictures, in the words of both screens (step S4, B3). They are rendered in Blender on this
// computer by the code "ivaldi render" runs (one Blender at a time: a render waits its turn), into the data folder's renders folder.
import { ask, type AsOpened } from "./words.ts";

interface Picture { view: string; file: string; width: number; height: number; seconds: number }
export interface Rendered { ok: boolean; pictures?: Picture[]; refusal?: string; changed?: true }

export const PICTURES = "Four views (iso left, front, iso right, back) in Blender, as the approval set. This takes a few minutes, and waits if another render is going.";
/** Why there can be none yet, from the same words about the shop files. */
export const pictureWhy = (shopWhy: string) => shopWhy.replace("shop files are", "renders are");
export const makePictures = ({ saved, print }: AsOpened): Promise<Rendered> => ask<Rendered>("/api/render", { saved, print });
export const pictureAt = (file: string) => `/api/picture?f=${encodeURIComponent(file)}`;
