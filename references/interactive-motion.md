# The signature moment, and the system behind it

One thing on the site is worth telling someone about. The rest moves quietly in the same way.

## Find it

From the client's own material:

1. **What do they do that nobody else does?** A tuner listens for two strings to stop wobbling. A tiler puts dull clay in a fire.
2. **What changes, that you could see or hear?** Wobble to stillness. Pink clay to deep green.
3. **Which part can the visitor do?** Turn the lever. Be the fire, by scrolling.

Write three as: *when the visitor [does this], [the thing from the subject] [changes], and they understand [one fact].* Then test them:

- **Swap.** Put a business from another trade in the sentence. If it still works ("when they scroll, the photo grows"), throw it out.
- **Tell.** Say what happens without naming an effect. "You tune the name", not "it has a nice parallax".

Give it the name, the headline or the main photograph.

## Build it

`src/motion/motion.ts` has the parts: `track`, `pin`, `handle`, `spring`, `frames`, `pieces`, `morph`. Each hands you a number, and the subject decides what it looks like. Touch, the keyboard, less movement and slow phones are handled. Add an npm library only when they can't do it.

Mark it `data-signature="what it is"`. Then:

- **The first frame is a finished picture**, before any script runs.
- **The phone gets its own version**: shorter, stacked or a different idea. `pin()` won't build without one.
- **Stop anywhere and it still reads**, finished the way they were going. Scrolling decides when something appears, never how much of it. No line crosses words.
- **The space goes back** when the scene ends.
- With less movement or no script, every word is there.

## Then the system

Import `src/motion/motion.css` in the shared layout and set its times and curve to suit the material: iron swings and sits, clay is slow, paper snaps. Sections use `data-motion="arrive"`, groups `gather`, pictures `uncover`. Better, let other pages echo the moment: the tuner's piano keys come level as you pass.

Leave out everything fading up, headings arriving letter by letter, cursors with a tail, tilting cards and logos going round.

`node scripts/palate.mjs motion check` measures up to six pages and says what to fix. Where it couldn't tell, open its pictures. The moment itself is yours to judge.
