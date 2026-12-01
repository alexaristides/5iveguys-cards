/**
 * Puts the squad's new signings (lib/signings.json) in the database: their card on the 5ive Guys
 * team and, if a fantasy season is running, their fantasy player.
 *
 * The production build runs it after `prisma db push` ("build" in package.json), so a signing goes
 * live with the deploy that adds them. It only adds what's missing: a card or fantasy player that
 * is already there is never changed, so edits made in the admin stay.
 *
 * By hand: DATABASE_URL=… node scripts/sync-signings.mjs
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const TEAM = "5iveguysfc";
const signings = JSON.parse(readFileSync(new URL("../lib/signings.json", import.meta.url), "utf8"));
const prisma = new PrismaClient();

/** Card positions (LW, CAM…) → fantasy roles, as toFantasyPosition in lib/fantasy.ts. */
function fantasyPosition(position) {
  if (position === "GK" || position === "DEF") return position;
  return ["CDM", "CM", "CAM"].includes(position) ? "MID" : "FWD";
}

const nameKey = (name) => name.trim().toLowerCase();

async function main() {
  const channel = await prisma.channel.findUnique({ where: { slug: TEAM }, select: { id: true } });
  if (!channel) {
    console.log(`signings: no "${TEAM}" team in this database, nothing to add`);
    return;
  }

  await prisma.$transaction(async (tx) => {
    // One run at a time: two builds at once would both find a card missing and add it twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sync-signings'))`;

    for (const s of signings) {
      const card = await tx.card.findFirst({
        where: {
          channelId: channel.id,
          OR: [{ legacyId: s.id }, { imageUrl: s.image }, { name: s.name, kit: s.kit }],
        },
        select: { id: true },
      });
      if (card) continue;
      await tx.card.create({
        data: {
          channelId: channel.id, legacyId: s.id, name: s.name, kit: s.kit, rarity: "common",
          imageUrl: s.image, backImageUrl: s.backImage ?? null, attribute: s.attribute, position: s.position,
        },
      });
      console.log(`signings: added ${s.name}'s card`);
    }

    // The season the fantasy API serves (activeSeason in lib/fantasy-db.ts).
    const season = await tx.fantasySeason.findFirst({ where: { isActive: true }, orderBy: { createdAt: "desc" } });
    if (!season) return;
    const players = await tx.fantasyPlayer.findMany({ where: { seasonId: season.id }, select: { name: true, price: true } });
    const inSeason = new Set(players.map((p) => nameKey(p.name)));
    // No prices (FANTASY_RULES.prices is off) = everyone costs 0. If they're on, start at £5.0m like any unrated player.
    const price = players.some((p) => p.price > 0) ? 50 : 0;

    for (const s of signings) {
      if (inSeason.has(nameKey(s.name))) continue;
      await tx.fantasyPlayer.create({
        data: { seasonId: season.id, name: s.name, position: fantasyPosition(s.position), price, imageUrl: s.image },
      });
      console.log(`signings: added ${s.name} to fantasy (${season.name})`);
    }
  });
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
