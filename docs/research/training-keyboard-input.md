# What a browser receives from a keyboard that runs the layout

Research for the ticket [What do browsers receive from a keyboard that runs the layout?](https://github.com/rafaelromao/layerbench/issues/482)
on the map of the training module. Done on 2026-12-28.

## Answer

- **The page gets characters, not presses.** A layer key held or tapped, a combo, a macro and an
  adaptive key are all settled in the keyboard. The page sees only the keys the keyboard then
  reports. It can never tell which way a character was typed.
- **Time a character by the `timeStamp` of its `keydown`, and take the character from `input`.**
  `keydown.timeStamp` is when the system got the key and stays right when the page is busy. The
  `timeStamp` of `input` is when the page got to it.
- **A macro cannot be told by its speed alone.** ZMK's default spacing puts 45 ms between two
  characters of a macro, slower than the 40 ms KeyBr takes as the fastest a person types. The layout
  does tell: the engine's typing path says which characters come from one press.
- **A tap-hold reports its tap late**, often on release. Letters under home row mods look slower
  than they are, by as much as the key was held.
- **Accents come three ways**: one `input` with the accented letter, a composition, or a Unicode
  sequence that depends on the system. A page that handles `input` and `compositionend` covers the
  first two.

## Measured in Chrome

Chrome 159 on Linux (X11), in a window on a virtual display. Key presses were sent to the X server
through its XTEST extension, so the browser took them as it takes a keyboard's. The page logged every
event on a focused `<textarea>`. No physical keyboard was used: the macro timings are ZMK's defaults,
sent by a script.

| Sent | What the page saw |
|---|---|
| `qu` as a ZMK macro at its defaults (30 ms down, 15 ms between) | two ordinary characters, `keydown` 46 ms apart |
| `qu` with no delay at all | both characters in order, all four key events with the same `timeStamp` |
| One-shot Shift, then `a` 120 ms later | `keydown` Shift, then `keydown` `A`; one `input`, `A` |
| Shift held, then `a` | the same, but for the order of the two `keyup` |
| `a` held 900 ms | one `keydown`, then more from 660 ms on, 40 ms apart, each with `repeat: true` |
| Six letters, 100 ms apart, the page busy 80 ms in every 100 | `keydown.timeStamp` 100 to 102 ms apart; the handler ran up to 30 ms late |
| `´` then `a` on US International | `keydown` with `key: "Process"`, a composition, `input` with `á` and `isComposing: true`, `compositionend` with `á` |
| The same two keys as a macro, 45 ms apart | the same events; `á` arrived whole |

In the busy page, a time taken in the handler would have been wrong by up to 30 ms on a 100 ms
interval. The event's own `timeStamp` was not.

## Dead keys on other systems

[KeyBr's recorded event logs](https://github.com/aradzie/keybr.com/tree/05a37bc5265f65ff538c59c613db29442f345d51/packages/keybr-textinput-events/lib)
(Chrome 130, Firefox 132 and Safari 17.6, in 2024) show the systems differ. These were read, not run
again here.

| System | A dead key, then its letter |
|---|---|
| Windows (Chrome, Firefox) | `keydown` `Dead`, then `keydown` `á` and a plain `input` `á`. No composition events |
| macOS (Chrome, Firefox) | `keydown` `Dead`, a composition that shows the accent, then `á` at `compositionend` |
| macOS (Safari) | the same, with the composition and `input` events logged before their `keydown` |
| Linux (Firefox) | a composition, `compositionend` before the last `input` |

The [UI Events specification](https://github.com/w3c/uievents/blob/8c1b80982c16b10f28a210e4541ac799dbe39a51/sections/keyboard.txt)
asks for composition events on any dead key, so Windows is the exception to it. The Chrome run above
gave `Process` where the specification has `Dead`. A page should therefore not wait for `key: "Dead"`.

## What the firmware does to the timing

From the [ZMK documentation](https://github.com/zmkfirmware/zmk/tree/603bc3c75759ae59ead26d7e772f91157833a2e8/docs/docs/keymaps)
and its `app/Kconfig`, and the [QMK documentation](https://github.com/qmk/qmk_firmware/tree/6edd6171afbf32db7149817868f47aadf6259ebe/docs).

| Behaviour | What reaches the host, and when |
|---|---|
| Macro | each key 30 ms down and 15 ms apart by default in ZMK, both settable, down to 0. QMK's `tap_code` waits 0 ms by default |
| Tap-hold | the tap is sent when the key is let go, or when another key settles it, up to the tapping term (200 ms by default). With `require-prior-idle-ms`, a key pressed soon after another is sent at once |
| Combo | its keys have to come within `timeout-ms`, 50 in ZMK's example. A key that is part of a combo is held back until the combo is ruled out |
| One-shot Shift | Shift goes down when tapped and stays down until the next key, or for a second. With `lazy`, it goes down just before that key, so the page sees no time between them |
| Layer key | nothing |
| Unicode key | a sequence that depends on the system: a hex input source on macOS, IBus or GTK on Linux, WinCompose on Windows. Most need setting up on the computer |

The combo row's delay for a key pressed alone follows from how combos are detected; it was not
measured.

## How precise the times are

[MDN](https://github.com/mdn/content/blob/ad10f9545044bd5f60fdd6530acc6a4e106df6b2/files/en-us/web/api/event/timestamp/index.md)
gives the rounding of `event.timeStamp` for an ordinary page: 0.1 ms in Chrome, 1 ms in Safari and in
Firefox. Firefox with `privacy.resistFingerprinting` rounds to 16.7 ms or more. Against letters 100 to
350 ms apart, all but the last are exact enough.

## What the two trainers do

- KeyBr reads characters from `input` (`insertText`) and `compositionend`, ignores repeated keys, and
  divides a character's time by one more than the number of Shift, Alt, AltGr and dead keys pressed for
  it. It leaves out a character whose average in a lesson is under 40 ms. ZMK's default macro, at
  45 ms, is just above that. A layer key is invisible, so its rule cannot count one.
- MonkeyType reads `beforeinput`, `input` and composition events, and takes its times with
  `performance.now()` in the handler.

## What this means for the Train page

1. Read characters from `input` and `compositionend`; read times from the last `keydown` before them.
   Where a character has no `keydown` of its own, use the time of its `input`.
2. Ignore `keydown` with `repeat: true`, and the character it types.
3. Compare in NFC, so `á` is one character however it came.
4. Group characters by the layout, not the clock: where the typing path makes several with one press,
   time the group from the character before it to its first, and count it once.
5. Take the times as a person's own progress against their own past. Between two keyboards they
   differ by tap-hold and combo settings the page cannot see.

## Not checked

- A physical ZMK or QMK keyboard, and Bluetooth, which adds a delay of its own.
- Unicode sequences from a keyboard, on any system.
- Windows, macOS, Safari and Firefox, other than through KeyBr's logs.

A prototype of the page could log these events, which would settle all three on the owner's own
keyboard.
