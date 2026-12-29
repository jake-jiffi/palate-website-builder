# The local grade

A free self-check with design in it, run on this machine. It is not a certified grade. Anyone can fake a number computed on their own machine, so never call it certified, quote it to a client or compare it with someone else's score. The number to share comes from palatemcp.com/grade. `palate_grade` refuses every customer, so never call it.

**Run it when the person asks for a grade.** Then give `verify` the result: `{"reviews":[{"scope":"taste","path":".palate/grade/local-grade.json","result":"passed"}]}`. It passes at `comparable` or `better`; worse is a design gap to fix, then grade again. Never edit the script: `verify` notices, and the grade doesn't count. On older sites `gate-done.sh`'s `taste` sub-gate refuses a build whose ladder reads worse than its exemplar, or whose `flattery.risk` is true.

## Run it

```bash
# 1. Capture, measure, fetch the references and write six comparisons to judge
node <package>/scripts/reference-capture/grade-local.mjs --url <preview> --out .palate/grade
# 2. Judge them (below) and save the answers as JSON
# 3. Score
node <package>/scripts/reference-capture/grade-local.mjs --out .palate/grade --judgements <answers.json>
```

It prints what to do next each time. When it can't reach the library itself, it names two free tools to call, `palate_grade_pack` and `palate_taste_score`, with the exact input: call them and run it again.

The first run downloads a model of about 356MB and says so first. Set `PALATE_MODEL_CACHE` to keep it. It says what is missing when a part can't run, and the grade rests on the rest: `measuredWeight` says how much.

## Judge it

Three references, each compared twice with the images swapped. **Give each comparison to a fresh subagent**, because an agent that saw both orders agrees with itself. If you can't, pass `--not-independent` and the result says so. Use the `system` text in the request file it names, word for word. Be blunt: most real websites are clearly worse than a library reference, and saying so is the job.

## Read it

- A cap first, then the findings in the order given.
- **A withheld number is the finding.** Below the library's median this check is known to flatter weak pages by up to 26 points, so it gives a range and won't give a number. Don't look for one.
- A page that never stops moving is reported as unsettled, and its appearance score is doubtful.
- It doesn't cover content, technical foundations or AI readiness, 34 of the 100.
- A gap of 2 points between runs is noise.
