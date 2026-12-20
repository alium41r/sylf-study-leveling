# Celebrations QA

An isolated page for the [level-up and rank-up celebrations](../../../documentation/design/celebrations.md). It uses the real overlay and scenes with made-up
sessions, and never signs in or touches the network. Production never imports it.

```sh
npx vite --config scripts/qa/celebrations/vite.config.mjs
```

Open `http://localhost:4392/` with one of these:

| Query | Shows |
| --- | --- |
| `?sheet=starfall\|gate\|skybreak&level=50&t=2.4,3.2,5.1` | One scene at many moments. The page ends with "sheet done". |
| `?play=starfall\|skybreak&kind=level\|rank&level=26` | The real overlay over a stand-in page. Add `&at=2.1` to hold a moment; the page then says "held". |
| `…&measure=9` | Plays it and reports frame timing. The window must be in view: browsers slow covered pages down to as little as one frame a second. |
| `?cost=gate\|skybreak\|starfall&level=50&t=2,5&w=1918&h=1199` | Milliseconds per frame, drawn back to back. Right even when the window is covered. |
| `?card=1` | The Appearance picker. Its Play buttons need the app's provider, so they do nothing here. |

Add `&mode=light`, `&preset=<id>` or `&accent=%23rrggbb` to change the look. Run nothing else while measuring.
