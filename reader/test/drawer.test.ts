// The drawer's fold model: which rows a whole file folded to its open
// ranges renders, and how a fold row opens.

const r = (start: number, end: number): DrawerRange => ({ start, end });

t("drawerRows: nothing for an empty file", () => {
  eq(drawerRows(0, []), [], "no lines, no folds");
  eq(drawerRows(0, [r(1, 3)]), [], "open ranges on an empty file draw nothing");
});

t("drawerRows folds above and below the excerpt", () => {
  const rows = drawerRows(200, [r(37, 45)]);
  eq(rows[0], { kind: "fold", from: 1, to: 36, where: "above" }, "fold above");
  eq(rows.filter((x) => x.kind === "line").map((x) => (x as { no: number }).no), [37, 38, 39, 40, 41, 42, 43, 44, 45], "the open lines");
  eq(rows[rows.length - 1], { kind: "fold", from: 46, to: 200, where: "below" }, "fold below");
  eq(rows.length, 11, "fold, 9 lines, fold");
});

t("drawerRows: no fold at the file's edges", () => {
  const top = drawerRows(10, [r(1, 6)]);
  eq(top[0], { kind: "line", no: 1 }, "a range from line 1 has no fold above");
  eq(top[top.length - 1], { kind: "fold", from: 7, to: 10, where: "below" }, "but folds below");
  const all = drawerRows(5, [r(1, 5)]);
  eq(all.every((x) => x.kind === "line"), true, "the whole file open: no folds");
});

t("drawerRows: a between fold for each gap", () => {
  const rows = drawerRows(100, [r(77, 84), r(7, 15)]);
  eq(rows.filter((x) => x.kind === "fold"), [
    { kind: "fold", from: 1, to: 6, where: "above" },
    { kind: "fold", from: 16, to: 76, where: "between" },
    { kind: "fold", from: 85, to: 100, where: "below" },
  ], "above, between, below in file order");
});

t("mergeRanges merges overlapping and adjacent ranges in order", () => {
  eq(mergeRanges([r(10, 12), r(1, 3)]), [r(1, 3), r(10, 12)], "sorted, apart");
  eq(mergeRanges([r(1, 5), r(4, 8)]), [r(1, 8)], "overlapping");
  eq(mergeRanges([r(1, 5), r(6, 8)]), [r(1, 8)], "adjacent");
  eq(mergeRanges([r(2, 3), r(1, 10)]), [r(1, 10)], "contained");
  eq(mergeRanges([]), [], "none");
});

t("unfold above opens the step ending at the fold's end", () => {
  eq(UNFOLD_STEP, 40, "a step is 40 lines");
  const open = unfold([r(97, 105)], { from: 1, to: 96, where: "above" }, false);
  eq(open, [r(57, 105)], "lines 57-96 join 97-105");
  eq(drawerRows(200, open)[0], { kind: "fold", from: 1, to: 56, where: "above" }, "56 lines stay folded");
});

t("unfold below opens the step from the fold's start", () => {
  eq(unfold([r(37, 45)], { from: 46, to: 200, where: "below" }, false), [r(37, 85)], "46-85 join");
});

t("unfold with shift opens the whole fold", () => {
  eq(unfold([r(37, 45)], { from: 46, to: 200, where: "below" }, true), [r(37, 200)], "below, all");
  eq(unfold([r(37, 45)], { from: 1, to: 36, where: "above" }, true), [r(1, 45)], "above, all");
  eq(unfold([r(7, 15), r(77, 84)], { from: 16, to: 76, where: "between" }, true), [r(7, 84)], "between, all");
});

t("unfold between opens a step at each end, or all of a short stretch", () => {
  const open = unfold([r(7, 15), r(117, 124)], { from: 16, to: 116, where: "between" }, false);
  eq(open, [r(7, 55), r(77, 124)], "16-55 and 77-116");
  eq(drawerRows(150, open).find((x) => x.kind === "fold" && x.where === "between"),
    { kind: "fold", from: 56, to: 76, where: "between" }, "21 lines stay between");
  eq(unfold([r(1, 5), r(86, 90)], { from: 6, to: 85, where: "between" }, false), [r(1, 90)], "80 hidden: all of it");
});

t("unfold opens everything when fewer than a step are hidden", () => {
  eq(unfold([r(10, 12)], { from: 1, to: 9, where: "above" }, false), [r(1, 12)], "9 above");
  eq(unfold([r(41, 45)], { from: 1, to: 40, where: "above" }, false), [r(1, 45)], "exactly a step above");
  eq(unfold([r(10, 12)], { from: 13, to: 14, where: "below" }, false), [r(10, 14)], "2 below");
});

t("foldText names the hidden lines", () => {
  eq(foldText({ from: 1, to: 36, where: "above" }), "⋯ 36 lines above", "above");
  eq(foldText({ from: 200, to: 200, where: "below" }), "⋯ 1 line below", "one line below");
  eq(foldText({ from: 16, to: 72, where: "between" }), "⋯ 57 lines", "between");
});
