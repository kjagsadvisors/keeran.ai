# CSV contract

Use Python 3 with the standard library. Run from the skill directory.

    python3 scripts/chart.py official.csv --film reviewed.csv --out study

For a first pass omit --film to create the complete ledger, then fill reviewed.csv from direct video inspection. Each official row is one counted scrimmage snap by the offense in chronological order. Keep no-plays and scoring returns in a separate audit file. Use UTF-8. Extra official columns are preserved.

Required columns are event (unique), game (unique per matchup, or team for a single game per opponent), drive, play (monotonically increasing integer per game), quarter, snap_clock, down, distance, kind, yards and result. Use pass, spike, sack, scramble, run or kneel for kind. Use complete, incomplete, TD or INT for a pass. Use the play yardage before penalty enforcement. Flag automatic first downs and replay changes separately. The next-snap check measures yards gained relative to distance, so reconcile penalty exceptions against the gamebook.

Film rows use event, clip, start, end and observation. Start and end are seconds in the original source. Additional columns can include front, shell, motion, rush, protection, leverage, route, run_fit, finish, tracking, confidence and alternative. Leave unobserved values blank. One row per event. Put alternate views in additional fields.

The script joins evidence, checks keys and ordering, and counts first and second down sacks followed immediately by a gain of at least the required distance. A sack without an ensuing same-drive play is listed separately. Use the output to find replays and investigate exceptions. The script cannot identify coverage from video. Compare only plays for which the particular feature is known. Show the denominator and the number of unclassified reps.

For a phone-friendly comparison, put source URLs with play timestamps in the film CSV under source. Use scripts/review.py to build a single HTML file with the notes and links. To use local clips, store paths relative to the directory above study, add --local and keep the media in place. The portable view omits local playback and links to the original timestamped film when available. Select representative plays by down, distance and game situation before drawing conclusions.

    python3 scripts/review.py study/ledger.csv comparison.html --title "Third down" --lead "Compare the first contact on these two plays."
