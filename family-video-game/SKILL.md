---
name: family-video-game
description: Turn a family photo into a Christmas fighting game. Everybody in the photo becomes a playable character in a santa hat, the game runs on this computer or a TV, and phones are the controllers. Free, no accounts or keys. Use for "turn my family into a video game", "family video game", "Christmas game with my family", "make us the characters", or when someone shares a family photo and wants a game.
---

# Family video game

The game is finished. Do not rebuild it or rewrite it. Your job is to put the family in and start it. Changes come after, only if they ask.

The person you're helping may never have used a terminal. Do every step yourself, keep messages short, and never ask them to run a command.

## 1. Get the game

If this folder isn't already on the computer, put it in the home folder:

```
git clone --depth 1 https://github.com/kjagsadvisors/keeran.ai.git ~/keeran.ai
```

No git: download `https://github.com/kjagsadvisors/keeran.ai/archive/refs/heads/main.zip` and unzip it. The game is in `family-video-game`.

Run `node --version`. Any version from 18 up works. If Node is missing, send them to https://nodejs.org/en/download for the normal installer, wait for them to say it's done, then carry on. There is nothing else to install: no `npm install`, no API key.

This has to run on their own computer (the Claude desktop app's Code tab, Claude Code, or Codex). In a plain web chat, say so and point them there.

## 2. Put the photo in

Ask for a family photo if they haven't sent one. Copy the file, unedited, into `family-video-game/my-family/`. Any name works. JPG, PNG and WebP work everywhere, and HEIC works on a Mac.

If you can see the photo but don't have the file, ask them to drag the photo file into the chat so you get its path. If that doesn't work, start the game and tell them to click **Add your family photo**. It does the same job.

## 3. Ask who's who

Look at the photo and ask one question, listing people left to right by what they're wearing: "Who's who? From the left: red jumper, glasses, the little one in blue, the dog." Don't guess names, ages or relationships.

Then write `my-family/people.json`:

```json
[
  { "name": "Dad", "x": 0.22, "y": 0.31, "hair": "short" },
  { "name": "Mia", "x": 0.48, "y": 0.52, "hair": "long", "kid": true },
  { "name": "Biscuit", "x": 0.71, "y": 0.78, "r": 0.07, "pet": true }
]
```

- `x`, `y`: the middle of the face, from 0 (left, top) to 1 (right, bottom). Close is fine: the game snaps to the nearest face.
- `hair`: `short`, `long` or `bald`. `hairColor` is optional, like `"#c9a26b"`.
- `kid`: makes them shorter.
- `pet`: gives them ears. Pets need `r`, the size of the head from its middle to its edge as a share of the photo's width.
- `photo`: only for more than one photo. The file name this person is in.

Leave out anybody they don't want in the game.

## 4. Start it

Run `node server.js` from `family-video-game` in the background and leave it running. It opens the game in their browser. If it doesn't open, use the address it prints.

Check it worked: after about 15 seconds `my-family/family.json` should exist and list everybody. If it isn't there, the game is asking them to confirm the faces on screen. Tell them to tap anybody it missed, then **Put them in the game**.

Then tell them this, and nothing more:

> Your family's in. Scan the code on the screen with your phone, pick who you are, and press Start. Everybody's phone has to be on the same Wi-Fi as this computer. Next time, open the "Start Game" file in the family-video-game folder.

Give them that folder's location too. For the TV: plug the computer in with HDMI or mirror the screen.

## If a phone won't connect

1. Same Wi-Fi as the computer, not the guest network, and mobile data off for a minute.
2. If the computer asked to allow incoming connections, the answer is Allow. On Windows that's the Private networks box.
3. A VPN on the computer or the phone can block it. Ask them to pause it.
4. Hotel, school and office Wi-Fi often blocks phones from reaching computers. A phone's hotspot fixes that.

Without phones it still works: click a character to play on the keyboard (two people fit), or press A on a game controller.

## When they want changes

Most changes are one line in `public/settings.js`: lives, match length, how many players, how hard the computer players are, how far people fly, sweater colours, the title, and the announcer's lines. Edit it, then have them refresh the game.

- Different photo or new people: put the new photo in `my-family`, update `people.json`, refresh. Small fixes are quicker on the game's **Edit family** screen.
- New stage: `public/stages.js` for the look, `STAGES` in `public/sim.js` for the platforms.
- Moves and rules: `public/sim.js`, then `npm test`.

Keep everyone in a santa hat unless they say otherwise.

## Privacy

The photo stays on their computer. Faces are found in the browser, and everything is saved in `my-family`, which git ignores. Never upload the photo, commit that folder, or put the game on a public website for them.
