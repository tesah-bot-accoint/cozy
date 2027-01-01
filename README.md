# cozy
A cozy game to play

Draw with the mouse and a little stone village builds itself.

```
npm install
npm run dev        # then open the address it prints
```

- **Build**: drag to draw a wall. Close a loop and it gets a roof. Click a wall low down for a door, higher up for a window, and click it again to brick it up.
- **Move**: drag a wall, corner or curve. The roof follows.
- **Erase**: click a wall to take it down.
- **Lift roofs**: takes the roofs off so you can see and build inside. Press it again to put them back.
- Right-drag turns the board, the wheel zooms, Ctrl+Z undoes.
- The browser remembers the scene. Save and Open keep it in a file. `?seed=5` grows another meadow.

`npm run build` makes a version to put on a web server in `dist/`. `npm test` runs all tests; the browser tests need Chromium (`npx playwright install chromium`, once). `PROGRESS.md` has the history and the design choices.
