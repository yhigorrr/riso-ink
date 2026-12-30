# riso-ink

The infamous soy ink for the browser.

Risograph ink for React: up to four inks, each on its own plate, multiplied where they overlap,
with grain, chips and a rough edge. It is the print engine behind
[riso.yhigorrr.xyz](https://riso.yhigorrr.xyz) ([source](https://github.com/yhigorrr/riso)).

## Install

```sh
pnpm add git+https://github.com/yhigorrr/riso-ink.git
```

It ships as TypeScript source, so the host compiles it. In Next.js:

```ts
const config: NextConfig = { transpilePackages: ["riso-ink"] };
```

React 19 is the only dependency. Printing needs WebGL2; without it the inks stay as flat,
multiplied HTML.

## Use

```tsx
import { Ink, Print, TEXTURES } from "riso-ink";

const RING =
    "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0ZM50 25A25 25 0 1 0 50 75A25 25 0 1 0 50 25Z";

<Print texture={TEXTURES.poster} className="poster">
    <Ink color="#00a95c" style={{ position: "absolute", top: 16, left: 16, fontSize: 128 }}>
        404
    </Ink>
    <Ink
        color="#ff6c2f"
        shape={RING}
        style={{ position: "absolute", top: 32, left: 96, width: 160, height: 160 }}
    />
</Print>;
```

Give the `Print` a size and `position: relative`; its canvas fills it.

- **`Print`** draws its inks onto one sheet. `texture` sets the finish, `seed` the noise.
  `sheet={[900, 1080]}` fixes the print's size in px, so the texture scales with the box.
  `mixing="layered"` lays the inks down in plate order in linear light, so thin ink stays
  saturated and a later ink sits slightly on top; `"opaque"` makes that top ink stronger. The
  default is a flat multiply. Its `ref` gives `reprint`, `inked(x, y)`, `exportPng` and `exportTexture`.
- **`Ink`** inside a `Print` is one line of type or a `shape`, an even-odd SVG path in a
  100 x 100 box. Elements of one colour share a plate, up to 16 each; `slot` (0 to 3) fixes the
  plate instead. Outside a `Print`, or with `html`, it inks any HTML as one flat colour, so it
  suits type, lines and drawings but not photos. A `canvas` carrying the same `data-plate`
  attributes prints from its own pixels, drawn in `#f00`.
- **`SelectionBox`** is a selection frame in the same ink: lines, punched corner squares and an
  optional badge. Pass `corners` (nw, ne, sw, se in px), or leave them out to frame a parent that
  is a size container.
- **`TEXTURES`** holds two finishes, `pen` and `poster`. A `Texture` is `grain`, `chips`,
  `edgeSize` and `bleed` from 0 to 100, plus an optional `mode`: `classic`, `fine`, `soft` or
  `screen` (halftone). `spread` is how far ink soaks past its edge in px, and `banding` (0 to 100) thins it in stripes across the sheet. `scale` sizes the grain apart from the edge (1 is
  one speck per px, 1/3 is three times finer), and `round` makes classic specks round.

`riso-ink/glsl` exports `RISO_GLSL`, the grain and noise functions for a GLSL ES 3.0 shader of
your own.

## Licence

[MIT](LICENSE).
