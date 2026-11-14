# Live check: a real DeepSeek reply in the Sylvie window

**Date:** 14 November 2026, with the owner's go-ahead. Local web server (`npm run dev`) and the desktop app (`SYLF_BACKEND_ORIGIN=http://localhost:3000`), on the account already signed in on this Mac.

## First attempt: handed to the Planner, no model call

The first wording began "Help me revise…" and asked for a "revision checklist". The server's planning detector (`lib/ai/sylvie/planner-bridge.ts`) treats "help me revise" with a study word as a planning request, so the route answered "I've prepared your request for Planner…" without calling a model (no cost). That is the existing routing, unchanged by this stage.

## Second attempt: the request

Make me some material on forces on an inclined plane. Put each of these in its own card, written as :::card id=… title="…" on one line, then the content, then ::: on its own line:
1. a free-body diagram of a block on a rough slope, as an ```svg code block;
2. a bar chart of the weight's components along and across the slope for a 10 N block at 10°, 20°, 30°, 40° and 50°, as a ```chart code block holding JSON {"type":"bar","title":…,"labels":[…],"series":[{"name":…,"values":[…]}]};
3. four flashcards, as a ```flashcards code block holding a JSON list of {"front":…,"back":…};
4. a three-question multiple-choice quiz, as a ```quiz code block holding a JSON list of {"question":…,"choices":[…],"answer":…,"explain":…};
5. a short to-do list for practising this, using - [ ] items.
Finish with one > [!tip] callout.

## The model's reply, as stored (`DEEPSEEK (deepseek-flash)`, 5913 characters)

````markdown
:::card id=incline-fbd title="Free-body diagram: block on a rough slope"
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 300" width="420" height="300">
  <!-- slope -->
  <polygon points="30,250 390,250 390,166" fill="#eef2f6" stroke="#94a3b8" stroke-width="2"/>
  <text x="150" y="272" font-family="sans-serif" font-size="13" fill="#475569">rough incline, angle θ</text>
  <!-- angle arc -->
  <path d="M 60 250 A 30 30 0 0 1 56 240" fill="none" stroke="#64748b" stroke-width="1.5"/>
  <text x="66" y="243" font-family="sans-serif" font-size="12" fill="#334155">θ</text>
  <!-- block (rotated to sit on slope) -->
  <g transform="translate(200,205) rotate(-24)">
    <rect x="-30" y="-34" width="60" height="34" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
  </g>
  <!-- weight W down -->
  <line x1="200" y1="205" x2="200" y2="275" stroke="#dc2626" stroke-width="2.5" marker-end="url(#aRed)"/>
  <text x="206" y="272" font-family="sans-serif" font-size="13" fill="#b91c1c">W = mg</text>
  <!-- normal N perpendicular to slope -->
  <line x1="200" y1="205" x2="176" y2="152" stroke="#2563eb" stroke-width="2.5" marker-end="url(#aBlue)"/>
  <text x="120" y="152" font-family="sans-serif" font-size="13" fill="#1d4ed8">N</text>
  <!-- component mg cosθ along normal (dashed) -->
  <line x1="200" y1="205" x2="224" y2="258" stroke="#f97316" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#aOrange)"/>
  <text x="228" y="262" font-family="sans-serif" font-size="12" fill="#c2410c">W cosθ</text>
  <!-- component mg sinθ down slope (dashed) -->
  <line x1="200" y1="205" x2="262" y2="233" stroke="#16a34a" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#aGreen)"/>
  <text x="242" y="205" font-family="sans-serif" font-size="12" fill="#15803d">W sinθ</text>
  <!-- friction f up the slope -->
  <line x1="200" y1="205" x2="140" y2="178" stroke="#7c3aed" stroke-width="2.5" marker-end="url(#aPurple)"/>
  <text x="112" y="182" font-family="sans-serif" font-size="13" fill="#6d28d9">f</text>
  <defs>
    <marker id="aRed" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#dc2626"/></marker>
    <marker id="aBlue" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#2563eb"/></marker>
    <marker id="aOrange" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#f97316"/></marker>
    <marker id="aGreen" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#16a34a"/></marker>
    <marker id="aPurple" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#7c3aed"/></marker>
  </defs>
</svg>
```
Four forces act: weight $W=mg$ straight down, normal reaction $N$ perpendicular to the slope, friction $f$ along the slope (opposing motion or its tendency), and any applied force. Resolve the weight into $W\sin\theta$ down the slope and $W\cos\theta$ into the surface.
:::

:::card id=incline-components title="Weight components vs slope angle (W = 10 N)"
```chart
{"type":"bar","title":"Weight components for a 10 N block","labels":["10°","20°","30°","40°","50°"],"series":[{"name":"Along slope (W sinθ) / N","values":[1.74,3.42,5.00,6.43,7.66]},{"name":"Across slope (W cosθ) / N","values":[9.85,9.40,8.66,7.66,6.43]}]}
```
As the slope steepens, the along-slope component grows and the perpendicular component shrinks. Check: $W\sin\theta$ and $W\cos\theta$ always satisfy $(\sin\theta)^2+(\cos\theta)^2=1$ when scaled by $W$.
:::

:::card id=incline-flashcards title="Flashcards: forces on an incline"
```flashcards
[
  {"front":"State the two weight components on a slope of angle θ.","back":"Along the slope: W sinθ (down the slope). Perpendicular to the slope: W cosθ (into the surface)."},
  {"front":"What is the normal reaction N for a block on a slope with no other perpendicular forces?","back":"N = W cosθ = mg cosθ. It balances the perpendicular component of weight."},
  {"front":"When does the block start to slide down?","back":"When the along-slope component exceeds maximum static friction: mg sinθ > μs mg cosθ, i.e. tanθ > μs."},
  {"front":"Write Newton's second law along the slope when sliding down with kinetic friction μk.","back":"ma = mg sinθ − μk mg cosθ, so a = g(sinθ − μk cosθ)."}
]
```
:::

:::card id=incline-quiz title="Quiz: forces on an inclined plane"
```quiz
[
  {"question":"A 10 N block rests on a 30° slope. What is the component of weight down the slope?","choices":["8.7 N","5.0 N","10 N","1.7 N"],"answer":1,"explain":"Down-slope component = W sinθ = 10 × sin30° = 10 × 0.5 = 5.0 N."},
  {"question":"On the same 30° slope, what is the normal reaction N (no other perpendicular forces)?","choices":["5.0 N","8.7 N","10 N","0 N"],"answer":1,"explain":"N = W cosθ = 10 × cos30° ≈ 10 × 0.866 = 8.7 N."},
  {"question":"The coefficient of static friction between block and slope is 0.4. At which angle does the block begin to slide?","choices":["about 21.8°","about 30°","about 45°","about 68.2°"],"answer":0,"explain":"Sliding starts when tanθ = μs, so θ = arctan(0.4) ≈ 21.8°."}
]
```
:::

:::card id=incline-todo title="Practice checklist"
- [ ] Draw a free-body diagram for a block on a rough slope and label all four forces.
- [ ] For $W=10\ \mathrm{N}$ at 15°, 35° and 55°, compute $W\sin\theta$ and $W\cos\theta$.
- [ ] Use $N=mg\cos\theta$ to find the normal reaction for a $2\ \mathrm{kg}$ block on a 25° slope ($g=9.8\ \mathrm{m/s^2}$).
- [ ] Find the angle at which a block with $\mu_s=0.5$ just begins to slide.
- [ ] Work through one full problem using $a=g(\sin\theta-\mu_k\cos\theta)$ and check the units.
:::

> [!tip]
> Always resolve along and perpendicular to the slope, not horizontally and vertically — then $\sum F_\perp = 0$ gives $N = W\cos\theta$ straight away.
````
