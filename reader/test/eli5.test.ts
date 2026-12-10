// The ELI5 level: below overview, drawing the overview layer and showing
// the descriptions' eli5 variant.

t("eli5 draws exactly the overview layer", () => {
  eq(visibleAt("eli5", undefined), true, "an overview element is drawn");
  eq(visibleAt("eli5", "standard"), false, "a standard-only element is not");
  const m = dialMapFixture();
  eq(mapDrawnBoxes(m, "eli5").map((b) => b.id), mapDrawnBoxes(m, "overview").map((b) => b.id), "map boxes");
  eq(mapDrawnEdgeIdx(m, "eli5"), mapDrawnEdgeIdx(m, "overview"), "map edges");
  const s = dialSeqFixture();
  eq(seqDrawnSteps(s, "eli5"), seqDrawnSteps(s, "overview"), "sequence steps");
  const tl = dialTlFixture();
  eq(tlDrawnLanes(tl, "eli5").map((l) => l.id), tlDrawnLanes(tl, "overview").map((l) => l.id), "timeline lanes");
  eq(anchorDrawnAt(m, "warmer", "eli5"), false, "a standard-only anchor is not drawn");
  eq(anchorDrawnAt(m, "cache", "eli5"), true, "an overview anchor is");
});

t("descriptionAt at eli5 reads the eli5 variant, falling back to the overview", () => {
  eq(descriptionAt({ overview: "skim", standard: "full", eli5: "in everyday words" }, "eli5"), "in everyday words");
  eq(descriptionAt({ overview: "skim", standard: "full" }, "eli5"), "skim", "no eli5: the overview");
  eq(descriptionAt(undefined, "eli5"), null, "nothing to show");
  eq(descriptionAt({ overview: "skim", eli5: "simple" }, "overview"), "skim", "overview never shows the eli5 text");
});

t("dialNext cycles eli5 → overview → standard when eli5 is on", () => {
  eq(dialNext("standard", true), "eli5");
  eq(dialNext("eli5", true), "overview");
  eq(dialNext("overview", true), "standard");
  eq(dialNext("standard", false), "overview", "off: the old toggle");
  eq(dialNext("overview", false), "standard");
  eq(dialNext("eli5", false), "overview", "eli5 gone: back on the overview");
});

t("hasELI5 looks at the header and every nibble", () => {
  const nb = (eli5?: string) => ({ description: eli5 ? { overview: "o", eli5 } : { overview: "o" } });
  eq(hasELI5({ overview: "o", eli5: "e" }, [nb()]), true, "header only");
  eq(hasELI5({ overview: "o" }, [nb(), nb("e")]), true, "one nibble");
  eq(hasELI5(undefined, [nb(), { description: undefined }]), false, "none");
});
