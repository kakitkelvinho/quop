/**
 * Group mode: the empty Groups slot on the panel rail starts it. The author
 * picks parts with plain clicks or box drags, then Enter, or the slot pressed
 * again, makes them a group; Esc cancels. One part is no group, so with fewer
 * than two picked it just stops.
 */

/** A key and what it does, as the mode badge shows it. */
export type ModeHint = [key: string, action: string];

/** The fewest parts a group is made of. */
export const GROUP_MIN_PARTS = 2;

/** What ending the mode does, with this many parts picked: group them, or just stop. */
export function finishGroupMode(picked: number): "group" | "stop" {
  return picked >= GROUP_MIN_PARTS ? "group" : "stop";
}

/**
 * The badge's hints: Enter names how many it would group once there are enough. Without `keys`, for
 * a touch screen, the Groups slot does what Enter does.
 */
export function groupModeHints(picked: number, keys = true): ModeHint[] {
  if (!keys)
    return [
      ["Tap", "pick"],
      ["Hold, drag", "box"],
      ["Groups", finishGroupMode(picked) === "group" ? `group ${picked}` : "stop"],
    ];
  return [
    ["Click", "pick"],
    ["Drag", "box"],
    ["Enter", finishGroupMode(picked) === "group" ? `group ${picked}` : "group"],
    ["Esc", "cancel"],
  ];
}

/** The Groups slot's name while the mode is live: what pressing it again does. */
export function groupSlotLabel(picked: number): string {
  return finishGroupMode(picked) === "group" ? `Group the ${picked} picked parts` : "Stop grouping";
}

/**
 * Select mode, from the folded inspector's Select button on a touch screen (#486): taps add parts
 * to the selection one at a time, or hold the table and drag a box. It is a selection, not a
 * Group, so the hints never say group.
 */
export function selectMoreHints(): ModeHint[] {
  return [
    ["Tap", "pick"],
    ["Hold, drag", "box"],
    ["Done", "finish"],
  ];
}
