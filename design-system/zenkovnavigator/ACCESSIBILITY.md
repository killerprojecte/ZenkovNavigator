## UI Pro Max Search Results
**Domain:** ux | **Query:** touch targets map selection reduced motion and contrast
**Source:** ux-guidelines.csv | **Found:** 3 results

### Result 1
- **Category:** Animation
- **Issue:** Reduced Motion
- **Platform:** All
- **Description:** Respect user's motion preferences
- **Do:** Check prefers-reduced-motion media query
- **Don't:** Ignore accessibility motion settings
- **Code Example Good:** @media (prefers-reduced-motion: reduce)
- **Code Example Bad:** No motion query check
- **Severity:** High

### Result 2
- **Category:** Touch
- **Issue:** Touch Spacing
- **Platform:** Mobile
- **Description:** Adjacent touch targets need adequate spacing
- **Do:** Minimum 8px gap between touch targets
- **Don't:** Tightly packed clickable elements
- **Code Example Good:** gap-2 between buttons
- **Code Example Bad:** gap-0 or gap-1
- **Severity:** Medium

### Result 3
- **Category:** Maps
- **Issue:** Map Camera Reduced Motion
- **Platform:** Web
- **Description:** Animated map camera moves such as flyTo tours, spinning globes and looping map animations can trigger vestibular symptoms
- **Do:** Keep MapLibre and Mapbox camera moves non-essential so the library skips them under prefers-reduced-motion; check prefers-reduced-motion yourself for custom loops (globe spin, Leaflet flyTo, deck.gl or Cesium flights) and jump instead of fly; give continuous map animation a pause control
- **Don't:** Mark decorative flights essential: true or start a requestAnimationFrame camera loop regardless of the motion setting
- **Code Example Good:** if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(spinGlobe); map.flyTo({center, zoom})
- **Code Example Bad:** map.flyTo({center, zoom, essential: true}); requestAnimationFrame(spinGlobe)
- **Severity:** Medium
