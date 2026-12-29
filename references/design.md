# Design the site

For each direction, make this plan before you draw anything.

## 1. Choose a thing with plenty of parts

Look in the client's work for something real: a tool, a room, a form they fill in, a job with stages. Its edges, labels, numbers and states can do a website's ordinary jobs. A mood or a clever comparison runs out below the opening.

Name three, and keep the one that does most of these jobs well, and belongs most to this client. For a swim school, its pool:

- **Divide the sections:** the lane rope, and the water gets deeper down the page.
- **Show what you can have:** six lanes, a class in each.
- **Say when and how much:** the board beside the big clock.
- **Settle the worry:** the depth marker, "You can stand up here".
- **Take the enquiry:** your name goes on the lane sheet, and stays there once it's sent.
- **Finish, in the footer:** the far wall, with the phone number tiled into it.

If a business in another trade could use it, keep looking.

## 2. Plan every section

One row each for the home page from top to bottom, one inner page, the form with its mistakes and its thank you, and the footer. Five columns: **what the visitor is asking, the client's answer, what the thing does here (section 3 says how), the shape, and what changes on a phone.** Save it in `.palate/plan-<id>.md`.

- **The opening** says what this is, where, and what to press. The client's strongest fact is in the headline or the line under it. With none, say plainly what they do.
- **The worry comes early.** What stops people getting in touch: the price, being judged, being told no? Say it as large as a headline, and answer it straight after with what the client does. Never make up a reassurance: with no answer in the material, ask, or leave the worry out.
- **Show the range:** everything they came to choose from, or at least five real ones.
- **The home page ends where people act.** Usually that's the form, three or four fields with the phone number beside it, and every main button goes there. A shop ends on what's for sale. If they walk in or book elsewhere, it's the hours or that link.

## 3. Compose it

In every section the thing **holds the content or shapes it**: how a list hangs, where lines fall, how numbers are lettered. A small picture of it, repeated, does neither. With the opening covered, a stranger should still know whose site it is.

**Their own good photographs come first, and large,** framed by the thing. Without any, draw it large in one careful style, or let type and layout do the work. A rough drawing is worse than none.

**Neighbours never share a shape.** Some to choose from: a photograph to three edges with words on it, a list as large as headlines, the thing as tall as the screen with its parts named, a price board, one word cropped by the screen, photographs overlapping, a strip, a form that is the thing.

**One element owns each screen**, about half of it. Words start at its edge, top or foot, and the page keeps to two or three left edges. Space around a strong element is fine; a paragraph alone in it looks lost. One sentence is a strip, not a screen. At least once, let something cross into the next section.

**One action,** in the same words in the header, the opening and the form. Anything playful looks like part of the picture, not another button.

**Type.** Look for the face in the client's own lettering, or the thing's. A phone headline takes four lines at most, so a wide face needs fewer words or a smaller size. If you tighten the letters, open the word spaces with `word-spacing`. Reading text is 17px or more, and nothing is under 14px.

**The phone is its own design.** Its first screen has what this is, the button, and enough of the thing to recognise. The header holds the name, the menu and any cart. Below the opening the main action and ringing stay in reach, usually in a bar along the bottom: give its height to `--phone-bar`.

## 4. Make one part of it move

Choose a change their work makes: clay goes from pink to green in the fire, a box of receipts becomes one return. Write: *when the visitor [does this], [the thing] [changes], and they understand [one fact].* Prefer scrolling, which reaches everybody, or one press on the thing. If it needs instructions, choose again.

`src/motion/motion.ts` has the parts, which handle touch, the keyboard, less movement and slow phones: `track`, `pin`, `along`, `handle`, `spring`, `frames`, `pieces`, `morph`. Add a library only when they can't do it. Mark the element `data-signature="what it is"`.

- **The first frame is a finished picture**, before any script runs, with colour behind loading photos, and it rests finished wherever they stop. Words are there or not, never half shown, covered or crossed, above all beside a scene that holds still on a phone.
- **The phone gets its own version**, and every word fits at 320 wide.
- **The space goes back** when the scene ends. Every word is there with less movement, or no script.

Then let the rest move as that thing would, with the times and curve in `src/motion/motion.css`: iron swings and settles, paper snaps. `data-motion` has `arrive`, `gather` and `uncover`, where the thing would move like that.

## 5. Look, then do the weakest again

Photograph it with `look` and go through every stop, phone first. Compose the two weakest again from nothing, rather than adjusting them. Then once more. Spend your time here: no check can tell you it's good.
