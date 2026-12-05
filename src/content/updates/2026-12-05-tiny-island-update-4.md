---
title: "Tiny Island Update 4: Look and Stories"
date: 2026-12-05T01:30:00
type: devlog
cover: ../../assets/updates/ti4-title.webp
---

Update 4 had two goals: the island should look like a real pixel game, and
every world should tell its own story. It was built in eight phases.

![Every world starts with a title card: its name, its myth and a prophecy](../../assets/updates/ti4-title.webp)

## What's new

- **A new look.** One palette for everything (Resurrect 64), new terrain,
  water that moves, shores with foam, shadows, weather and light that
  changes with the age.
- **New people.** Figures are built from layers: body, clothes, hair and
  tools. Heroes get a rim of light, and from close up you can read names.
- **Real towns.** Every people builds its own kind of houses. Rich centres,
  poor edges, gardens, laundry lines, lanterns, paved squares and new
  buildings like the tavern, the smithy and the palace.
- **Motion and sound.** Birds, gulls, butterflies, fireflies and falling
  leaves. Weddings, births, crownings and battles get their own effects, and
  the island has its own sounds now.
- **Every world is different.** A name, one of six island shapes (a great
  island, twins, a ring with a lake, a volcano, a long island, many small
  ones) and one of six starts: two rivals, an empire, islands apart, exiles
  arriving by ship, old ruins with relics, or a scarce paradise.
- **A myth and a prophecy.** Each world has a story of how it was made, and
  a prophecy that may or may not come true.

![A town 60 years in](../../assets/updates/ti4-town.webp)

![Many islands, each one waiting to be found](../../assets/updates/ti4-island.webp)

## The narrator

The old storyteller only poked the island when it got too quiet. Now an
unseen narrator watches every year how tense things are: wars, deaths,
feuds, hunger, fast growth. Then it decides whether the story needs a
**turning point**, should be left alone, or needs a rest.

The story runs in **acts**: a calm start, a rising storm, the reckoning
(a big war, a disaster, a fallen throne or a prophecy come true) and the
ashes afterwards. Then it starts again.

Each act has **main characters**: a hero, a rival, a ruler, sometimes a
prophet or a chosen one. They live a little longer, their plots matter
more, and the cinema shows them more often.

Turning points happen only once per world and only when they fit: a
strange ship, ore at the border of two realms who hate each other, an heir
who vanishes, betrayal in an old alliance, forbidden love between two
peoples at war, a prophet after a disaster, or the mountain waking up when
the prophecy talks about it.

All of it is in the new **Story** tab of the Rules window: the act, the
tension over time, the main characters and the open threads.

![The Story tab: act, tension, main characters, open threads](../../assets/updates/ti4-story.webp)

![The Saga tab: the world's name, myth, prophecy and peoples](../../assets/updates/ti4-saga.webp)

## The Book of the World

Every world now writes its own book: **The Book of** the island, opened
with the new 📖 button or the H key. A new chapter starts with each new act,
with each turning point, or after 80 years. Each chapter gets a title from
its biggest event, like «Chapter II – The League» or «The Fire of Mount
Ash».

A page tells the chapter in a few sentences, with the real names, places
and numbers. Next to it are the main character, drawn as a portrait, and a
map of the borders at the end of the chapter. Below that: how many were
born, how many died, and who ruled. The chapter that is still running is
written live.

![A page of the book: the story, the hero and the borders](../../assets/updates/ti4-book.webp)

- **Persons.** A list of all main characters with their life dates. A
  click takes you to them, or to their grave.
- **Save as image.** One page, or the whole book with a cover.
- **Epilogues.** When a people dies out, or in the year 1000, the book
  looks back on everything so far. Then the story goes on.
- **In the cinema.** The end of each chapter gets its own card.

![A page saved as an image](../../assets/updates/ti4-book-page.webp)

![The cinema shows the end of a chapter](../../assets/updates/ti4-book-cinema.webp)

## What was hard

- **Testing a narrator.** A story needs a hundred years to show anything. My
  first long test ran ten times longer than planned because I counted a game
  year wrong, and the browser it ran in slowed itself down while it waited.
  In the end I ran the island without a browser: six worlds, 150 years each,
  about half a minute per world.
- **Small figures with detail.** The first new figures were as big as a
  house. Now they are drawn at half size but with twice the detail.
- **A book that writes itself.** The chronicle forgets old entries, so the
  book keeps its own notes: the best events, the dead, the rulers and how
  the main characters looked. Births are counted separately, because the
  chronicle only lists the births of favourites.
- **Many islands on one screen.** The title card first only showed the main
  island. Now the camera flies from the open sea over all known islands.

## Bugs fixed

- Two ruins could get the same name.
- The second relic was sometimes found only after 200 years. Ruins now lie
  closer to the first camps.
- The strait between twin islands sometimes became a straight line into
  the open sea.
- The lake of a ring island looked like the deep ocean.
- Old saves still load. They get a world name and story of their own, and
  their book starts where they are now.
