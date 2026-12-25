# The independent critic

For whoever is running the build. The critic starts with its own instructions already loaded, so don't open them, and don't send it this page. **The critic doesn't do the builder's work, and the builder doesn't pass its own.**

| When | What happens |
| --- | --- |
| **Selected-direction pass** | Once the chosen direction can be opened, before its design spreads to other pages. Pages that don't exist yet aren't failures. |
| **Final-site pass** | Before handing over, by a **fresh critic**, over everything agreed. |
| **Jury** | The deeper version. You start it when the work needs it; a person can also ask with the `jury` command. |

A small edit needs its own checks, not a critic.

## You decide when to go deeper

**The coordinator owns escalation. Do not wait for a manual jury request, a ladder result or a rating event.** When the page, or the critic, shows a real gap in design, originality or motion, brief a stronger revision and keep going while rounds remain. Design below 9, or Creativity or Motion below 8, are useful signals, not required triggers. Do not merely list those gaps at handover. A stronger move is a better composition, a better use of the pictures or type, or a better signature moment, never arbitrary spacing tweaks for a missing creative idea. Keep what works, the chosen identity and the facts. Say in a line what you saw and what you'll do, then proceed without routine approval pauses.

Something you couldn't open, sign in to or test is a limit to report, not a reason to redesign. A broken interaction is repaired however good it looks.

## One allowance

There are **at most four builder rounds** for the chosen direction and scope. Corrections, jury revisions and final repairs all use it up. Building pages isn't a round. Write the count in `.palate/critique/` before you hand over each round, including one that gets interrupted. A new stage, command or session doesn't reset it. Only a new direction or scope the person asks for does.

Stop when the target is met, something outside blocks you, or **two rounds in a row show no improvement you can point to**. If rounds run out first, the result is "target not met", said plainly.

Respect review-only requests and explicit limits on testing or changes.

## Run a round

1. **Review.** Start `palate-critic` with the host's own agent tool. In Codex, or without a registered agent, start a general agent and tell it to follow [palate-critic.md](../agents/palate-critic.md). Give it the package and project folders, the preview address and how to restart it, the pass, the brief, the chosen direction, the references used, any earlier report and the pictures `look` has just taken, so it doesn't start by taking its own. The rest it finds for itself. Meanwhile, carry on with work that doesn't rebuild what it's looking at, such as the facts and browser evidence for `verify`.
2. **Fix.** Give its brief to a separate builder, one worker on the site at a time. Say what should be true afterwards, not every line of CSS. Wait for it: the task isn't finished when you delegate it.
3. **Recheck.** Send the result back to the same critic, which marks each finding resolved, unresolved or regressed. The final-site pass and a jury's last review use a fresh one.
4. After a change to shared files, refresh the chosen option with `option`.

With no agent tool, follow the critic's file yourself and say that independence was unavailable. Never invent an agent or a pass. Critique evidence is not runtime verification or a deployment receipt.
