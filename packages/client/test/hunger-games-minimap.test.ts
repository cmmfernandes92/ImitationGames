import { describe, expect, it } from "vitest";
import { buildArenaMap } from "../src/modules/hunger-games/overlay/minimap.ts";
import { fitMap, treasureMapSvg } from "../src/modules/hunger-games/overlay/treasure-map.ts";

/** The arena minimap's treasure map: drawn from the board's own cells, the same every time. */
describe("the treasure map", () => {
  const map = buildArenaMap();

  it("is the same picture for the same board", () => {
    expect(treasureMapSvg(map.cells, map.size, 440)).toBe(treasureMapSvg(map.cells, map.size, 440));
  });

  it("draws each sector's look", () => {
    const svg = treasureMapSvg(map.cells, map.size, 440);
    expect(svg.startsWith("<svg")).toBe(true);
    // pines, peaks, sinter, canopies, arches, willows, the horn
    for (const ink of ["#40562f", "#9a8c78", "#f6eed6", "#2f5a34", "#e9dcc0", "#5b7a4a", "#d9a93a"]) expect(svg).toContain(ink);
  });

  it("fits the whole board inside the square", () => {
    const fit = fitMap(map.cells, map.size, 220);
    for (const c of map.cells) {
      const [x, y] = fit.toMap(c.centre[0], c.centre[1]);
      expect(x - fit.r).toBeGreaterThan(0);
      expect(x + fit.r).toBeLessThan(220);
      expect(y - fit.r).toBeGreaterThan(0);
      expect(y + fit.r).toBeLessThan(220);
    }
  });
});
