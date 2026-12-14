---
name: football-film-study
description: Break down American football defenses on film, chart NFL or other football games snap by snap, check protection, pressure, run fits and coverage, and test explanations for scores against stops and play logs. Use for film study, coaching reviews or evidence for a football breakdown.
---

# Football film study

Work in the current conversation. Review the supplied footage directly. Keep the user's film restrictions, including film-only requests. Never send footage or prompts to another AI chat.

## Establish the sample before picking examples

1. Identify game, opponent, unit and question. For a game or multi-game diagnosis, make one ledger entry per official defensive snap across the requested games. Use official play-by-play and video when available. Include every quarter, overtime, sacks, spikes, runs, scrambles and incompletions. Keep nullified plays, special teams and return scores separate. Use the final ruling after replay. If the user asks about a single play, go directly to that play.
2. Inventory each video from beginning to end. Identify possession and match quarter, snap clock, field position, down and distance. A replay is another angle. Resolve clock differences against the gamebook. If film is incomplete, keep the missing rows visible as log-only. With film alone, use local snap IDs and restrict rates to the observed sample. Never fill in a coverage call from a box score.
3. Work in chronological batches until every available snap has a row or an explicit unresolved flag. Use the [charting guide](references/charting.md) to read each rep. Inspect alignment, reaction to motion, the first steps after the snap, the decisive block or route break, the throw or cut, and the finish. Slow down for exchanges, leverage changes or disputed timing. Seek the end-zone view for line play and All-22 for safety rotation if supplied. Keep timestamps and say what the broadcast cuts off.

## Test a football explanation

Start from the formation, adjustment, conflict and response. Locate the first moment an advantage appears and identify the defender or blocker who still has a chance to change the outcome. Explain how the offense exploits it. Consider protection, disguise, separation, quarterback movement and tackling before choosing a cause. Name an assignment or a specific bust only with corroboration.

Group comparable downs by distance, field zone, personnel and situation before comparing results. Check alternative explanations such as game state, one opponent, a short field, a turnover return or yards after the catch. Trace the next snap after sacks and third-down stops, including subsequent fourth downs, and the drive result. Seek a matched stop and a failure in the same situation. If no comparable stop exists, say so. Test the pattern outside scores and against a second game before calling it recurring.

Use [the ledger specification](references/ledger.md) and scripts/chart.py when structured data is available. Keep attempts, dropbacks, rushes and drives separate. Give numerators, denominators, source and uncertainty. Keep provider blitz tags distinct from visible rush counts. Do not infer individual blitz tags from a team split.

## Deliver evidence

Lead with the best supported finding in plain English. Provide a timestamped replay cue for the key play, a similar stop, and the deciding difference. Include the counts of logged, visually reviewed and unseen snaps, the chart, source links and the strongest limitation. Separate film, official rulings, tracking and inference. If the question asks for a reel, choose examples after charting, use the actual footage, and keep the spoken claim within the evidence. A highlight compilation cannot establish a full-game film rate.

For an interactive review, run scripts/review.py as described in the ledger guide. Verify its initial pair or direct the reader to a better comparison. Use source links for a portable file.
