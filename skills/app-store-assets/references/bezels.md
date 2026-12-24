# Device bezels

Screenshots and creative videos that show a device use a real Apple bezel. Fallbacks apply only when no official art exists for that device or the user declines the download or license, and the handoff says which one was used.

```text
device key -> bezels.mjs resolve -> 1. global store        -> found: PNG path
                                    2. installed Koubou    -> found: PNG path
                                    3. missing             -> ask the user once -> user accepts
                                                              the license -> add -> resolve again
```

## Contents

- [Global store](#global-store)
- [Resolve before anything else](#resolve-before-anything-else)
- [When a bezel is missing](#when-a-bezel-is-missing)
- [Keep bezels out of git](#keep-bezels-out-of-git)
- [Compose inside the bezel](#compose-inside-the-bezel)

## Global store

Bezels live in one store per machine, shared by every repository: `~/.local/share/app-store-assets/bezels/`. It holds the PNG files and `index.json`. Pass `--store <dir>` to use another location.

```json
{
  "schemaVersion": 1,
  "bezels": [
    {
      "device": "iphone-duo",
      "posture": "inner-open",
      "orientation": "landscape",
      "color": "night-sky",
      "file": "iPhone Duo - Night Sky - Inner Open Landscape.png",
      "sha256": "...",
      "sourceUrl": "https://devimages-cdn.apple.com/design/resources/download/Bezel-iPhone-Duo.dmg",
      "retrieved": "2026-12-01"
    }
  ]
}
```

A device key is the lowercase device name with hyphens, such as `iphone-18-pro-max`, `ipad-pro-m5-13`, or `iphone-duo`. `posture` exists only for devices that have more than one, such as `outer-closed` and `inner-open`. A repository names the device key, posture, and orientation in its template source. It never stores a bezel path or a copy of the file.

## Resolve before anything else

Run the resolver from the installed skill directory. It reads local files only. It never downloads and never opens a disk image.

```text
node scripts/bezels.mjs resolve --device iphone-18-pro-max
node scripts/bezels.mjs resolve --device iphone-duo --posture inner-open
node scripts/bezels.mjs list
```

| Result | Meaning | Exit |
| --- | --- | --- |
| `found` | `path` is the PNG. `source` is `store` or `koubou`. `sha256` and `colors` are included. | 0 |
| `ambiguous` | The device has several postures or orientations. Pass `--posture` or `--orientation`. | 1 |
| `missing` | Nothing on this machine matches. `onThisMachine` lists other colours, postures, and orientations of the same device. `download` names the Apple file, URL, and size when known. | 1 |

Lookup order is the global store, then frames bundled in an installed Koubou package (`site-packages/koubou/frames`, found by its `Frames.json`). Matching is by device key and ignores word order, so `ipad-pro-m4-13` finds Koubou's `ipad-pro-13-m4`. An older model is never returned for a newer device. Without `--color`, the first indexed colour of that posture and orientation is used, and `colors` lists the alternatives.

Reuse before download. Before asking for a download, check whether `onThisMachine` lists a usable variant of the same device. A Koubou frame is used in place and is not copied into the store. Report the `source` and `file` of every bezel used, so a reviewer can see when an older Koubou frame stood in.

## When a bezel is missing

1. Ask the user once, with the file name, URL, and size from the `missing` result. Downloading needs approval. For a device without a recorded download, point the user to [Apple Design Resources](https://developer.apple.com/design/resources/) and do not guess a URL.
2. The user opens the disk image and accepts its license. The agent must not accept it, and must not attach the image by a route that skips the dialog. Open the images one at a time. Three opened together showed only one dialog.
3. After the user confirms, copy the needed PNG into the store:

```text
node scripts/bezels.mjs add --file "<path to the PNG inside the mounted image>" \
  --device iphone-18-pro-max --orientation portrait --color black \
  --source-url https://devimages-cdn.apple.com/design/resources/download/Bezel-iPhone-18.dmg
```

`add` copies the file, records its hash, source URL, and retrieval date, and replaces the index entry for the same device, posture, orientation, and colour. It refuses a different file under an existing name. Add `--posture` for multi-posture devices.

Check Apple's [marketing guidelines](https://developer.apple.com/app-store/marketing/guidelines/) before using a bezel. If no official art exists, or the user declines the download or the license, build the outputs that do not need that bezel. For the rest, fall back in this order and state which one applied: unframed authentic captures, a drawn neutral frame, or a reviewed editable handoff.

## Keep bezels out of git

Apple's license forbids redistributing the bezels on their own. Never commit a bezel PNG, a disk image, or a bezel-only layer such as an extracted mask or a pre-scaled frame. The generator recreates those from the store. Composed outputs that show the app inside the bezel may be committed.

The bundle contract copies every input into `sourceFiles`. The bezel is the one exception. Record its device key, posture, orientation, colour, file name, `sha256`, and source (`store` or `koubou`, plus the source URL when known) in a tracked provenance file inside the bundle, and list that provenance file in `sourceFiles`. The resolver prints all of these values.

An output that needs no bezel must still build when the store is empty. A missing bezel skips only the outputs that use it, and the build reports which ones.

## Compose inside the bezel

Apple's bezel PNG has a transparent screen opening. The composer finds that opening, turns it into a mask, clips the capture with the mask, and draws the bezel on top. Square capture corners never show outside the rounded screen.

```text
bezel PNG -> find opening -> flood-fill mask -> clip capture with mask -> draw bezel on top
```

1. Read the alpha channel of the bezel. Start at the centre pixel. If it is not transparent, walk right along the centre row to the first transparent pixel. A hinge may be drawn at the centre.
2. Flood-fill the opening from that seed, across every pixel with alpha below 250. This threshold includes the half-transparent edge pixels. Write the filled pixels as an opaque mask of the bezel's size.
3. Take the opening's rectangle from the bounding box of the filled pixels. Do not measure it along the centre row or the centre column. A Dynamic Island sits on the centre column in portrait and on the centre row in landscape, and a single scan line stops at it.
4. Scale the bezel, the mask, and the capture by one factor. Place the capture at the opening's rectangle, grown by one pixel on each side to hide seams. Clip it with the mask.
5. Draw the bezel over the clipped capture. Apply any drop shadow to the whole device group, not to the capture.

```js
// Runs in a browser canvas, for example through the repository's existing Playwright renderer.
const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
const open = i => data[i * 4 + 3] < 250;
let seed = Math.floor(height / 2) * width + Math.floor(width / 2);
while (!open(seed) && (seed + 1) % width) seed++; // step off a hinge drawn at the centre
const seen = new Uint8Array(width * height);
const stack = [seed];
let x0 = width, y0 = height, x1 = -1, y1 = -1;
while (stack.length) {
  const i = stack.pop();
  if (seen[i] || !open(i)) continue;
  seen[i] = 1;
  const x = i % width, y = (i - x) / width;
  x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  if (x > 0) stack.push(i - 1);
  if (x < width - 1) stack.push(i + 1);
  if (y > 0) stack.push(i - width);
  if (y < height - 1) stack.push(i + width);
}
// opening = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; seen is the mask.
```

Print the measured opening for each bezel and compare it with the capture size. On the four Apple files used on 2026-12-01 the opening matched the App Store capture size exactly: 1320 x 2868 for iPhone 18 Pro Max, 2064 x 2752 for iPad Pro (M5) 13-inch, 1398 x 2034 for the iPhone Duo outer display, and 2853 x 2007 for the Duo inner display. A different aspect ratio means the wrong bezel, posture, or orientation. Do not stretch the capture to fit. Older Koubou frames can have other opening sizes, so measure them too.

Use the same resolver and technique for creative video. Resolve one bezel per posture, and composite each frame's capture inside it.
