---
title: "Tiny Island Update 5: Free Realms"
date: 2026-12-09T20:00:00
type: devlog
cover: ../../assets/updates/ti5-banner.webp
---

Update 5 ends the four fixed peoples. Realms are now founded, conquered
and united as the island goes along. On top of that, wolves become dogs,
inventions get their own moment on screen, and you can tell a trade ship
from a warship at a glance. It was built in five phases.

![A new invention: a banner at the top, with who found it, where and when](../../assets/updates/ti5-banner.webp)

## What's new

- **Bigger and smaller brushes.** The brush goes from 1 to 30 tiles, round
  or square, with a preview of exactly which tiles it hits. `[` and `]` or
  Alt + mouse wheel change the size.
- **Life in groups.** One click places 1 to 50 people or animals, spread
  out on walkable land. People come mixed: men and women, young and old,
  each with their own look and character. Hold and drag to place more.
- **Pens that work.** Farm animals now belong to their place («Owned by
  Ashcove»). Hunters leave them alone, the shepherd only takes what the
  herd can spare, and wolves only get in when nobody guards the pen.
- **Free realms.** New people are wanderers without a realm. When four or
  more of them stay together, they found a village and a new realm with its
  own name, colour and banner. Realms grow daughter villages, conquer,
  unite in peace and split apart again.
- **Traditions.** What a place is good at comes from what it does: a
  village that fishes a lot becomes known for its seafarers. There are also
  woodcutters, stonemasons, horse lords, farmers and warriors.
- **Wolves become dogs.** Wolves eat from the scrap heap at the edge of a
  village, and kind people feed them. Every generation gets a little tamer,
  until the first dog of a place is born. Dogs have names and jobs: herding
  dogs guard the pens, hunting dogs go with the hunters, war dogs march with
  the army, and the rest live with a family. A new god power, **Tame**,
  turns a wolf into a dog at once.

![The island split into realms, each with its own colour](../../assets/updates/ti5-realms.webp)

![A family dog in Amberbay. Every dog has a name and a home](../../assets/updates/ti5-dogs.webp)

![The tools: brush size from 1 to 30, round or square](../../assets/updates/ti5-build.webp)

## Inventions you can see

Inventions used to hide in the chronicle. Now every invention gets a banner
at the top of the screen with its icon, the inventor, the place and the
year. A click on the banner flies the camera to the inventor. When a realm
enters a new age, a big card shows up in the middle of the screen.

- **Inventors get a title**, like «Maya the Castlebuilder» or «Mira the
  Wheelmaker».
- **The first of its kind.** The first cart, the first field, the first
  musket or the first ship on the high seas gets a sparkle and a little sign
  on the map.
- **Inventions spread.** Neighbours and trade partners learn from each
  other over time, with a smaller banner: «Printing spreads to Ashbay».
- **Every village sign** shows the icon of the newest invention of its
  realm.
- **Your choice.** In the Rules window: banners for all inventions, only for
  new ages, or none.

![A click on the banner: the inventor and her title](../../assets/updates/ti5-inventor.webp)

![The first cart of a city](../../assets/updates/ti5-first.webp)

## Trade ships and warships

A trade ship is wide and round, with a light sail, a coin on it, barrels
and crates on deck and a small white flag. It sails slowly and turns away
when enemy warships come close or its port is under attack.

A warship is long and narrow, with a pointed bow, sails in the colour of its
realm with a golden cross, shields along the rail and oars, or cannons once
the realm knows gunpowder. In a war it flies a red war flag. Warships are
faster and sail in formation.

From far away, a coin or a sword shows above every ship. Warships on their
way to attack always show a red sword. Hover over a ship to see where it is
going: «Trade ship – Windheath → Brightglade, carrying grain» or «Warship –
sailing to attack Redmoor».

![A trade ship and a fleet of warships on the attack](../../assets/updates/ti5-ships.webp)

## What was hard

- **Empty pens.** Before changing anything, I logged every farm animal
  that died and what killed it. The answer surprised me: the pens were
  always empty. The shepherd was the last job that got handed out, so nobody
  ever got it. Now every pen gets a shepherd right after the first farmers.
- **Four peoples everywhere.** The old peoples were in almost every part of
  the game: the editor, religion, diplomacy, statistics, the panels. All of
  it now works with realms that come and go.
- **Wolves that never came.** The first version had wolves die out, or turn
  into dogs all at once. Then, in a long test, most worlds had no dogs at
  all: the wild packs lived too far from people, and the few that came to a
  scrap heap ran away from the villagers and starved. Now hunger is stronger
  than fear, and new packs show up at the edge of the land people know. In
  six test worlds, the first dog was born between year 19 and 36, and wild
  packs still roam.
- **The colour of a dog.** Every colour on the island comes from one
  palette. A cream-coloured dog was quietly turned into the grey of the
  pavement and vanished on the streets.

## Bugs fixed

- Hunters killed farm animals that belonged to a village.
- On narrow phones, the tool bar was cut off on the left. Now it scrolls.
- Hovering over a dog broke the label under the mouse.
- Old saves still load: the four old peoples become four realms, and their
  old strengths become traditions.
