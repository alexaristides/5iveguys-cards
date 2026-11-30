import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CARDS } from "../cards";
import { buildSquad } from "../motm";
import SIGNINGS from "../signings.json";

/** The card positions (Position in lib/cards.ts). */
const POSITIONS = ["GK", "DEF", "CDM", "CM", "CAM", "LW", "RW", "ST"];
const inPublic = (path: string) => existsSync(fileURLToPath(new URL(`../../public${path}`, import.meta.url)));

describe("new signings (lib/signings.json)", () => {
  it("are squad cards with their art in public/", () => {
    for (const s of SIGNINGS) {
      expect(s.kit, s.name).toMatch(/\bKit$/);
      expect(["Pace", "Power", "Skill"], s.name).toContain(s.attribute);
      expect(POSITIONS, s.name).toContain(s.position);
      expect(inPublic(s.image), s.image).toBe(true);
      if (s.backImage) expect(inPublic(s.backImage), s.backImage).toBe(true);
    }
  });

  it("are in the card list once, as common cards", () => {
    for (const s of SIGNINGS) {
      const cards = CARDS.filter((c) => c.id === s.id);
      expect(cards, s.id).toHaveLength(1);
      expect(cards[0]).toMatchObject({ name: s.name, player: s.name, kit: s.kit, image: s.image, rarity: "common" });
    }
  });

  it("join the squad", () => {
    const squad = buildSquad(
      CARDS.map((c) => ({ id: c.id, channelId: "5g", name: c.name, kit: c.kit ?? null, position: c.position ?? null, imageUrl: c.image })),
    );
    for (const s of SIGNINGS) expect(squad.map((p) => p.name)).toContain(s.name);
  });
});
