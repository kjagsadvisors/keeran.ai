# Family video game

Your family photo, turned into a Christmas fighting game. Everybody in the photo is a character in a santa hat, and everybody plays from their own phone.

![Snowy Rooftop](images/rooftop.jpg)

## Set it up

You need a computer and a photo of your family. The game is free and needs no keys. Setting it up with Claude Code needs a paid Claude plan (Pro is $20 a month).

1. Open the Claude app on your computer and go to the **Code** tab. (Claude Code and Codex work too. The regular chat doesn't, because the game has to run on your computer.)
2. Paste in [this prompt](Prompt.txt) and attach your family photo.
3. Tell Claude who's who. It puts everybody in the game and opens it.
4. Scan the code on the screen with your phones, pick who you are and press Start.

Next time, double-click **Start Game** in the `family-video-game` folder. To play on a TV, plug the computer in or mirror the screen.

![By the Tree](images/by-the-tree.jpg)

## Without Claude

Download this repo (Code → Download ZIP), open the `family-video-game` folder and double-click **Start Game.command** on a Mac or **Start Game.bat** on Windows. If you don't have [Node.js](https://nodejs.org/en/download), it sends you there first. A Mac may block the file the first time: go to System Settings → Privacy & Security and choose Open Anyway. Then click **Add your family photo** in the game.

## How to play

Every hit raises your percentage, and the higher it is, the further you fly. Knock everybody off the stage.

| | phone | keyboard |
|---|---|---|
| move | left thumb | W A S D |
| jump, and again in the air | Jump | Space or W |
| hit, or hold it for a big one | Hit | F |
| throw a snowball | Snowball | G |
| block | Block | H |

Push up or down while you hit for different moves. Presents fall from the sky: a giant candy cane, a star that means you can't be hurt, triple snowballs, or hot cocoa that heals you. Nobody to play with? The computer plays the rest of the family. Up to 8 people can play.

## Change it

Tell Claude what you want different, or open [public/settings.js](public/settings.js): lives, match length, difficulty, how far people fly, sweater colours, the title and what the announcer says. **Edit family** in the game fixes names, hair, kids and pets.

## A phone won't connect

Put it on the same Wi-Fi as the computer, not the guest one. If the computer asks to allow connections, say yes. Hotel and office Wi-Fi often blocks this, and a phone hotspot gets around it.

## Your photo

It stays on your computer, in the `my-family` folder. Nothing is uploaded by the game. If you use Claude to set it up, Claude sees the photo you attach.

## License

MIT. Built with three.js, face-api and qrcode-generator ([licenses](public/vendor/LICENSES.txt)).
