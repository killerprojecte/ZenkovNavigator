# Zenkov Navigator: map-first neutral implementation

The pinned UI UX Pro Max workflow generates the reference brief and shadcn / accessibility guidance via `scripts/generate-design.sh`. The player's neutral, flat, no-ETA brief takes precedence over suggested decorative design tokens.

- Use the shadcn new-york-v4 Radix registry for button, card, badge, tabs, select, slider, switch, and separator. The only global stylesheet maps Neutral theme tokens and base styles. Do not reintroduce product-specific button CSS or a themed hero.
- Primary interaction is map selection, not searching unknown room names. Offer keyboard focus and selection on each selectable footprint, and use the same shape for pointer selection.
- Card and evacuation use the original icons, spawn uses numerals, and selected rooms use floor tint rather than box pins. Labels and symbols have fixed world anchors with no movement transitions. Neutral shadcn tokens support light/dark/system; map route/road overrides remain optional.
- A tilted orthographic camera renders the source 3D model, physically separated room floors, and depth-tested paths. There are no permanent region borders. Manor sections remain separate and energy/lab support height cutaway. The route popup auto-fits the current section, supports a separate preview of the other section and labels planned targets with route step numbers where space permits.
- No automatic scrolling or repaint loop. Movement confirmation or manual layer change updates the picture; all steps remain scrollable.

- Desktop left-drag reverses both orbit axes relative to single-touch orbit, and right-drag pans; single touch orbits by default and can switch to panning. Two fingers pan and zoom around their midpoint; transitions do not jump or trigger selection. Fit the selected segment after resizing or focusing it. The step list scrolls independently. Use one fixed camera pivot and no ease-in-out on anchored pins.

- Walking segments use the same step number and ink as the instructions. Use a contrast outline, sequenced arrows, alternate lanes only on shared walk edges, and a step-only view on both map and overlay. No new route edges or artificial detours are introduced by the presentation.

- Native map icons, route arrows and step markers are ground-plane decals in the same depth pass as the walls. Do not add an X-ray SVG line over occluding geometry; only keyboard/pointer targets and optional text labels live above the scene.

- Route preview is a controlled shadcn dialog accessible before starting a run. Keep the camera bearing fixed across sections, animate just one world-space cursor, and expose pause/replay, step jumps and a scrubber with touch targets. Respect reduced motion and pause when hidden. The scrubber represents the preview only, not predicted travel time. The draft plan never updates the active run or popup.
- During preview, keep traversed segments visible in neutral thin ink within the displayed floor/cut; draw the current direction in stronger colored ink and hide future segments. The scrubber rewinds the trail without touching the run.
