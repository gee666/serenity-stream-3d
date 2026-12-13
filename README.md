# Serenity Stream 3D

Steer a wooden boat through a mountain valley. Swing your net for butterflies, follow chains of spirit lights, and find a line through the rapids. Choose a short journey to a landing or see how far you can go on the endless river.

**[Play in your browser](https://gee666.github.io/serenity-stream-3d/)** · [Watch the cinematic trailer · 0:54](https://gee666.github.io/serenity-stream-3d/trailer.mp4?film=2)

[![Watch the Serenity Stream 3D film: a small wooden boat among floating lanterns at dusk](docs/trailer.jpg)](https://gee666.github.io/serenity-stream-3d/trailer.mp4?film=2)

The film follows a butterfly from a lotus blossom to a river lit by lanterns. It was staged in the game's 3D world with custom camera moves and an original score.

## Controls

| Action | Touch | Keyboard or mouse |
| --- | --- | --- |
| Steer | Drag left or right | A / D or ← / → |
| Paddle faster or slow down | Slide up or down | W / S or ↑ / ↓ |
| Swing the net | Tap | Space or click |
| Enter Stillness when the lotus is full | Double-tap | F or Shift |
| Change view | Tap the camera beside Pause | C |
| Look around | Drag with two fingers | Drag the mouse |
| Pause | Tap Pause | Escape or P |

For a water-level view, choose **Settings → View → Starting view → At the bow**. Choose **Behind the boat** to see the net and the obstacles ahead.

## Run locally

Use Node.js 22.12 or newer and a browser with WebGL 2 support.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://127.0.0.1:5173/). Run `npm test` for the test suite or `npm run build` to create the GitHub Pages build in `dist/`.
