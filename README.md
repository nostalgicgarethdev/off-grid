<p align="center">
  <img src="docs/images/01-quiet-1600x900.png" alt="Off-grid: a radio mast drawn in dots" width="100%">
</p>

<h1 align="center">Off-grid</h1>

<p align="center"><strong>Perps for when the internet goes quiet.</strong></p>

<p align="center">
  <a href="https://off-grid.icu">off-grid.icu</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#whats-real-and-whats-simulated">What's real</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

---

Off-grid is a trading desk that works without a network. You key a perps order in morse code, it gets packed into a 300-byte radio frame, cut into twelve Reed-Solomon shards, carried over a simulated shortwave band at 7.040 MHz, rebuilt on the far side from whichever shards survived, and filled on a paper slab.

Every byte in that chain is real and runs in your browser. The air between the two radios is simulated, and we say so in the open. The code that does the encoding is a small, dependency-free TypeScript core you can read in an afternoon, test from the command line and reuse anywhere.

**Live demo:** https://off-grid.icu


<p align="center">
  <img src="docs/images/site-hero.png" alt="The Off-grid site: headline and a dotted radio mast" width="100%">
</p>

## How it works

```mermaid
flowchart LR
    A["Straight key<br/>680 Hz sidetone"] --> B["Morse decoder<br/>dits and dahs to text"]
    B --> C["Order parser<br/>side + lots"]
    C --> D["300-byte frame<br/>magic, fields, CRC-32"]
    D --> E["Reed-Solomon<br/>4 data + 8 parity = 12 shards"]
    E --> F["Simulated band<br/>7.040 MHz, shards drop"]
    F --> G["Rebuild from<br/>any 4 shards"]
    G --> H["Check CRC-32<br/>decode the order"]
    H --> I["Paper slab<br/>fill and settle"]
```

### 1. Key it in morse

You tap the straight key (mouse, touch, or the space bar when the key is focused). A press shorter than 2.2 units is a dit, longer is a dah, with one unit at 85 ms. A gap of four units closes a letter and ten closes a word. While the key is down the page plays a 680 Hz sidetone through Web Audio. The decoder turns your dits and dahs back into text, and the order parser reads text like `L 4` (long four lots) or `S 12` (short twelve). Code: [`src/core/morse.ts`](src/core/morse.ts), [`src/core/order.ts`](src/core/order.ts).

<p align="center">
  <img src="docs/images/site-key.png" alt="The morse key section" width="100%">
</p>

### 2. Pack it into a 300-byte frame

The order becomes exactly 300 bytes. The size follows the radio frame in the Bunkercoin walkthrough. The field layout is our own. Integers are big-endian, and the last four bytes are a CRC-32 over everything before them, so one flipped bit anywhere is caught on the far side. The morse you keyed travels inside the frame as the audit trail. Code: [`src/core/frame.ts`](src/core/frame.ts), [`src/core/crc32.ts`](src/core/crc32.ts).

| Bytes | Field | Notes |
|---|---|---|
| 0-3 | Magic | ASCII `OGP1` |
| 4 | Version | `1` |
| 5 | Type | `0x02`, order |
| 6-7 | Sequence | per-station counter, 16 bits |
| 8-11 | Time | Unix seconds, 32 bits |
| 12-19 | Callsign | up to 8 ASCII characters, space padded |
| 20 | Market | slab id, `88` on the demo desk |
| 21 | Side | `0x4C` (`L`) or `0x53` (`S`) |
| 22-23 | Lots | 16 bits |
| 24-25 | Morse length | bytes used in the next field |
| 26-225 | Morse, as keyed | up to 200 bytes of `.` `-` ` ` `/` |
| 226-229 | Nonce | random, so identical orders never share a frame |
| 230-295 | Padding | zeros |
| 296-299 | CRC-32 | IEEE polynomial, over bytes 0-295 |

<p align="center">
  <img src="docs/images/03-frame-1600x900.png" alt="A 300-byte frame laid out as a colour-coded byte grid" width="100%">
</p>

### 3. Cut it into twelve shards

The frame goes through a systematic Reed-Solomon erasure code over GF(2^8) with a Cauchy matrix: four data shards of 75 bytes (the frame itself, in order) and eight parity shards. Any four of the twelve rebuild the frame, whichever four they are. That is the same one-in-three ratio as Bunkercoin's 32:96 frame coding, scaled down so a frame fits a handful of bursts. Because the code is systematic, a clean link needs no decoding at all. Code: [`src/core/reedSolomon.ts`](src/core/reedSolomon.ts).

```mermaid
flowchart TB
    F["Frame, 300 bytes"] --> D0["D0<br/>bytes 0-74"]
    F --> D1["D1<br/>bytes 75-149"]
    F --> D2["D2<br/>bytes 150-224"]
    F --> D3["D3<br/>bytes 225-299"]
    D0 & D1 & D2 & D3 --> P["8 parity shards<br/>P0 ... P7"]
    D0 & D1 & D2 & D3 -. "sent" .-> AIR(["The air"])
    P -. "sent" .-> AIR
    AIR -- "any 4 of 12 arrive" --> R["Invert a 4x4 matrix<br/>over GF(256)"]
    R --> OUT["Frame rebuilt,<br/>CRC-32 checked"]
```

<p align="center">
  <img src="docs/images/06-shards-1600x900.png" alt="Twelve shards, eight of them lost, four enough to rebuild" width="100%">
</p>

### 4. Send it across a simulated band

The page runs a stand-in for the shortwave band at 7.040 MHz. You tune the receiver, and the further you sit from the net frequency, the more shards go missing. These are the loss odds the simulation uses per shard ([`src/lib/air.ts`](src/lib/air.ts)):

| Tuned offset from 7.040 MHz | Chance a shard is lost |
|---|---|
| up to 300 Hz | 4% |
| up to 900 Hz | 30% |
| up to 1800 Hz | 62% |
| beyond | 93% |

Ten fictional stations also key paper orders onto the same net. Their frames are real bytes, and their trades land on the same slab as yours. If fewer than four shards get through, the order fails and nothing is filled, which is the point: you can feel where the code stops working.

<p align="center">
  <img src="docs/images/04-waterfall-1600x900.png" alt="A dotted waterfall around 7.040 MHz" width="100%">
</p>

### 5. Settle it on a paper slab

When the frame decodes, the order fills on a paper slab at the current mark. Moving the mark settles PnL through the percolator payout order. It runs the same way whether the numbers are paper or not: the loser's capital pays first, then the insurance well, and if that is still not enough the shortfall is cut from the winner. Nothing is borrowed or minted to make a winner whole. Code: [`src/core/slab.ts`](src/core/slab.ts).

```mermaid
flowchart LR
    W["Winner is owed<br/>|PnL|"] --> L{"Loser's capital<br/>covers it?"}
    L -- yes --> P1["Paid in full<br/>from loser"]
    L -- no --> I{"Insurance well<br/>covers the rest?"}
    I -- yes --> P2["Loser's capital<br/>+ insurance"]
    I -- no --> C["Loser's capital<br/>+ insurance<br/>then cut the winner"]
```

On the demo slab the loser's capital is 40,000 paper atoms, the insurance well is 15,000, one crank moves the mark at most 6 points, and a lot is worth 1,000 atoms per point.

```text
long 4 lots from 100. loser capital 40000, insurance 15000

mark   pnl      from loser   from insurance   cut from winner
104    16000    16000        0                0
112    48000    40000        8000             0
118    72000    40000        15000            17000
136    144000   40000        15000            89000
```

<p align="center">
  <img src="docs/images/site-slab.png" alt="The paper slab desk" width="100%">
</p>

Every fill also prints a QSL card, the old radio-hobby postcard that confirms a contact. It carries your callsign, the frame's CRC and the slab details, and downloads as a PNG.

<p align="center">
  <img src="docs/images/qsl-sample.png" alt="A QSL confirmation card" width="70%">
</p>

## What's real and what's simulated

| Piece | Status | Detail |
|---|---|---|
| Morse keying and decoding | Real | Timing is read from your key presses and decoded to text |
| 680 Hz sidetone | Real | Web Audio oscillator in your browser |
| 300-byte frame | Real | Actual bytes with magic, fields, nonce and CRC-32. Copy the hex, paste it into the decoder, flip a bit and watch it fail |
| Reed-Solomon 4+8 | Real | Systematic GF(256) code. Tested: all 495 ways of keeping four shards of twelve rebuild the frame |
| Slab payout order | Real logic, paper money | Loser's capital, then insurance, then cut the winner. No wallet, no deposit, no mainnet order |
| The band at 7.040 MHz | Simulated | A model inside the page. Nothing is transmitted, and nothing propagates anywhere |
| Other stations | Simulated | Ten fictional callsigns run by the page, with real frames and paper trades |
| World map | Illustrative | Dotted from Natural Earth land data (public domain). Station positions are drawn for show |
| Bunkercoin network | Not part of this | We borrow its frame size and one-in-three coding ratio, not a live chain |

## Quick start

You need Node 22.18 or newer (TypeScript runs natively there, so the tests and examples need no build step).

```bash
git clone https://github.com/nostalgicgarethdev/off-grid.git
cd off-grid
npm install

npm run dev        # the site, with hot reload
npm test           # unit tests for the core
npm run build      # typecheck and production build into dist/
```

### Try the core from the command line

```bash
node examples/encode-order.mjs "L 4"        # key, frame, shard, drop 8 at random, rebuild
node examples/encode-order.mjs "S 12" 6     # drop 6 shards instead of 8
node examples/settle.mjs                    # walk the slab payout order
```

`encode-order.mjs` prints something like this (hex shortened here):

```text
1. morse      .-.. / ....-   (reads back as "L 4", sidetone 680 Hz)
2. frame      300 bytes
              4f475031010200016b0ad7cf4f472d44454d4f20584c0004000c2e2d2e2e
              ...
              side byte 21 = 0x4c (Side), CRC-32 = eea1f6e1
3. shards     12 total: D0..D3 carry the frame, P0..P7 are parity
4. the air    dropped 8: D0 D1 D2 D3 P0 P1 P2 P7
              heard 4: P3 P4 P5 P6
5. rebuild    from P3, P4, P5, P6
              CRC good. long 4 lot(s) on slab 88, from OG-DEMO, keyed .-.. / ....-
              identical to the original frame: true
```

### Use it in your own code

```ts
import { textToMorse, parseOrder, encodeFrame, decodeFrame, encode, decode, FRAME_BYTES } from './src/core/index.ts'

const morse = textToMorse('L 4')
const { side, lots } = parseOrder('L 4')!

const frame = encodeFrame({
  seq: 1, time: Math.floor(Date.now() / 1000), callsign: 'OG-K7M',
  market: 88, side, lots, nonce: 0x5eed0f1d, morse,
})

const shards = encode(frame)                              // 12 shards
const heard = shards.map((s, i) => (i % 3 ? null : s))    // keep 4: D0, D3, P2, P5
const rebuilt = decode(heard, FRAME_BYTES)!               // { data, used }
const result = decodeFrame(rebuilt.data)                  // { ok: true, order, crc }
```

The core has no dependencies and no DOM or Node APIs, so it runs in a browser, in Node, or in a worker.

### Check the whole page in a real browser

`scripts/flow.mjs` drives the built site with Playwright: it keys an order by hand, sends it, checks the shard rebuild, pastes the hex into the decoder, tampers with a byte and expects a CRC failure, cranks the slab, downloads a QSL card and checks the mobile layout has no horizontal overflow.

```bash
npm i --no-save playwright && npx playwright install chromium
npm run build && npx vite preview --port 4173 &
node scripts/flow.mjs http://localhost:4173 /tmp/offgrid-shots
```

## Project structure

```text
src/
  core/                 the real parts: no UI, no browser APIs
    morse.ts            ITU morse, key timing, text <-> dits and dahs
    order.ts            the "L 4" order grammar
    frame.ts            300-byte frame: layout, encode, decode
    crc32.ts            CRC-32 (IEEE)
    reedSolomon.ts      GF(256) Cauchy erasure code, 4 data + 8 parity
    slab.ts             paper slab: PnL and the payout order
    index.ts            barrel export
  lib/                  browser-side helpers
    audio.ts            Web Audio sidetone, hiss and static
    air.ts              the simulated 7.040 MHz band and its loss model
    band.ts             the ten fictional stations
    worldmap.ts         generated dotted world map
    token.ts            public token constants
  components/           React UI: key, radio, band map, frame view, slab desk, QSL card
  App.tsx               the page
test/core.test.ts       unit tests, run with node:test
examples/               command-line demos of the core
scripts/flow.mjs        end-to-end browser check
docs/images/            images used in this README
public/                 brand marks and fonts (open licences included)
```

Built with Vite, React 19 and TypeScript. The page is drawn on a 2D canvas as a dot field, in the same spirit as a halftone print.

## Tests

`npm test` runs 12 tests on Node's built-in test runner:

- morse round-trips and matches the ITU table, with key timing for dits and dahs
- the order grammar accepts `L 4` and `short12` and rejects zero lots, 26 lots and nonsense
- CRC-32 returns the standard check value `0xcbf43926` for `123456789`
- a frame is exactly 300 bytes and decodes back to the same order
- a single flipped bit in six different places, and a truncated frame, are all rejected
- Reed-Solomon rebuilds the frame from every one of the 495 ways to keep four of twelve shards, and fails cleanly with three
- the first four shards are the frame itself
- the slab pays out in the percolator order, and PnL signs are right for longs and shorts

## Roadmap

- **Acoustic link.** Send frames speaker to microphone between two real devices, so the 680 Hz tone carries actual data across a room before it ever touches a radio.
- **Offline-signed orders.** Sign an order on the device with no connection, ship it as a frame, and let a gateway that does have internet relay it to Solana.
- **Real receivers.** Replace the simulated band with audio from an actual receiver, keeping the same frames and shards.

None of these exist yet.

## Credits

- **Bunkercoin.** The 300-byte radio frame size and the one-in-three erasure ratio come from toly's Bunkercoin radio-frame walkthrough. Off-grid borrows those two ideas. The field layout, the code and the rest are our own.
- **percolator.** The slab settlement order (loser's capital, then insurance, then cut the winner) follows the percolator payout rules.
- **Data and type.** Land shapes from [Natural Earth](https://www.naturalearthdata.com/) via world-atlas (public domain). Fonts are Instrument Serif, Instrument Sans and IBM Plex Mono, under the SIL Open Font License (licences in `public/fonts`).

Off-grid is an independent project. It is not made by or affiliated with the authors of Bunkercoin or percolator, and not affiliated with pump.fun.

## Disclaimer

The desk on this site is a paper simulation. It does not hold funds, place orders on any market or give financial advice. Any token is a separate thing from this code, and you should do your own research before buying one.

## License

[MIT](LICENSE)

**Token:** `Br9bEjENTnXu7tnneW2K3mGacLJ1VyVYBrhnMfxYpump` on Solana ([Solscan](https://solscan.io/token/Br9bEjENTnXu7tnneW2K3mGacLJ1VyVYBrhnMfxYpump)). The trading desk on the site is paper only and never touches a wallet. Not affiliated with pump.fun.
