# Zenkov Navigator: map-first neutral implementation

The pinned UI UX Pro Max workflow generates the reference brief and shadcn / accessibility guidance via `scripts/generate-design.sh`. The player's neutral, flat, no-ETA brief takes precedence over suggested decorative design tokens.

- Use the shadcn new-york-v4 Radix registry for button, card, badge, tabs, select, slider, switch, and separator. The only global stylesheet maps Neutral theme tokens and base styles. Do not reintroduce product-specific button CSS or a themed hero.
- Primary interaction is map selection, not searching unknown room names. Offer keyboard focus and selection on each selectable footprint, and use the same shape for pointer selection.
- Card uses the retail marker; loot and spawn use distinct geometry and numerals, not color coding alone. Keep all chrome neutral; map route/road overrides are optional user settings.
- A tilted orthographic camera renders the source 3D model, physically separated room floors, and depth-tested paths. There are no permanent region borders. Manor sections remain separate and energy/lab support height cutaway. The route popup auto-fits the current section, supports a separate preview of the other section and labels planned targets with route step numbers where space permits.
- No automatic scrolling or repaint loop. Movement confirmation or manual layer change updates the picture; all steps remain scrollable.
