# Football Film Study

Why did the defense give up a first down after a sack? Compare the play with a stop at a similar down and distance, then see where the two plays diverge.

## Try it in ChatGPT

Choose GPT-6.3 Astra in Work, attach your game footage, and name the defense and games. Include the gamebook if you have it. Paste this prompt.

> Use the football-film-study skill at https://github.com/kjagsadvisors/keeran.ai/tree/main/football-film-study. Read SKILL.md and the charting guide. Chart every defensive snap in the game logs and match the footage by clock, down and distance. Show me how the rush, protection, coverage and tackling affected the result. Check the snap after each sack. Compare a conversion with a similar stop and tell me exactly where to look. Use the included Python scripts to give me a CSV and a phone-friendly HTML review. Tell me how many plays you could see on film and which ones you know only from the log.

For a deeper breakdown, use the [full prompt](Prompt.txt). If your chat cannot open GitHub, attach a ZIP of this folder with the footage. Without code execution, ask for the chart and replay times in the chat.

## What to look for

On third and ten, did the receiver catch the pass beyond the sticks? Or did he catch it short and make a defender miss? The same first down can tell you two different things about the defense.

Open the HTML review and choose **A** and **B** to put two plays side by side. Filter for fourth downs, sacks or the next play after a sack. The chart distinguishes film observations from gamebook entries. Highlight footage can omit entire drives and leave deep coverage off camera.

## Claude Code or Codex

Ask your agent to install this folder as `football-film-study`. Give it your footage and the [instructions](SKILL.md). The agent reads the film. The Python 3 scripts use the standard library to check the chart, pair snaps and build the HTML review. See the [CSV format and commands](references/ledger.md) and the [football charting guide](references/charting.md).

The [MIT license](../LICENSE) covers the skill. Bring your own footage.
