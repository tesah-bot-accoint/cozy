# cozy
A cozy game to play

Draw with the mouse and a little stone village builds itself.

**To play:** download [`Hearthdoodle.html`](Hearthdoodle.html) (open it here, then press the download button) and double-click it. It opens in the browser, with nothing to install.

To run it from the source instead, with [Node.js](https://nodejs.org) 22 or newer:

```
npm install
npm run dev        # opens the game in your browser; if it is running already, opens that one
```

- **Build**: drag to draw a wall. Close a loop and it gets a roof. Click a wall low down for a door, higher up for a window, and click it again to brick it up.
- **Move**: drag a wall, corner or curve, and the roof follows. Everything else moves too.
- **Erase**: click anything to take it away.
- **Path** and **Road**: drag on the ground for stepping stones or a brick road.
- **Lamp**: click to put up a lamp, drag for a row. Click a lamp to take it away.
- **Tree**, **Bush** and **Flowers**: click to plant one, drag for a row. Indoors they come in a pot. Pressing the button shows pictures to choose from, such as palms, cacti and snowy firs. You get the one you chose until you choose another.
- **Animal** and **Person**: choose one from the pictures, click to add it, and it goes for strolls nearby.
- **Lift roofs**: takes the roofs off so you can see and build inside. Press it again to put them back.
- **Time of day**: a day lasts ten minutes, with a sunrise and a sunset, and goes by on its own. Slide the sun to any time, and press the button beside it to hold it there. **Evening** hurries on to the night, or to the next day.
- **Tips**: shows or hides the explanations at the bottom (key I). Your choice is remembered.
- **Room to build**: the land is 200 metres across. Arrow keys travel over it, the wheel zooms.
- **Hills**: the ground has hills and hollows. Walls and roads follow them, and the ground makes itself level under a house when you let go of the mouse.
- **Map**: the village stands in a land of meadows, forests, mountains, snow, desert and jungle, which you see all around it. Click anywhere on the map, or choose a region, to move the village there.
- Right-drag turns the board, the wheel zooms, Ctrl+Z undoes.
- The browser remembers the scene. Save and Open keep it in a file. `?seed=5` grows another meadow.

`npm run onefile` makes `Hearthdoodle.html` anew. `npm run build` makes a version to put on a web server in `dist/`. `npm test` runs all tests; the browser tests need Chromium (`npx playwright install chromium`, once). `PROGRESS.md` has the history and the design choices.
