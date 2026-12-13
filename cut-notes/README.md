# Cut Notes

Frame.io-style review inside Claude. Claude puts each render in a private review page; you pause anywhere and type, and
the note pins to that exact frame. Say "done" and Claude goes through every note, makes the change, replies under each
one, and loads the next round.

**Install:** paste this folder's link into Claude Code (or the Code tab in the Claude desktop app) and say
"set up the cut-notes skill". From then on, ask Claude to put renders in Cut Notes. Needs ffmpeg for the review
copies (`brew install ffmpeg`) and the Claude desktop app or claude.ai, which publish the review page.

Works without Claude too: open `cut-notes.html` in a browser, drop a video in, take notes, and "Copy for Claude".
