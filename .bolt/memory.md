# Project memory

## Product intent & audience

- ChronoHorizon (by AstroGPT): interactive 3D astrophysics simulation app; Parts 1–4 delivered, more parts expected.
- Audience: space/astronomy enthusiasts; values scientific accuracy plus visual immersion.
- Installable PWA (manifest, service worker, offline support, cosmic-themed icon).

## Brand personality & voice

- Sleek, futuristic "cosmic HUD" aesthetic; scientific yet accessible.
- Telemetry copy explains concepts (e.g., why Earth's time dilation is negligible; why Betelgeuse's surface gravity is near-zero).

## Visual design & UX direction

- Dark space palette, glassy/translucent panels, nebula fog, glowing star halos, cyan accents for orbit rings/probe.
- Three.js scene: ~7,800-star background in four depth layers, slow body spin, full orbit controls.
- 11 bodies: Sun, Mercury–Neptune, Sirius A, Betelgeuse. Procedural canvas textures only (no image assets): Earth noise continents/polar ice + drifting cloud shell; storm bands on gas giants (Great Red Spot, Neptune dark vortex); cratered Mercury; rust-mottled Mars with polar caps; per-frame animated boiling plasma textures for the three stars with additive glow halos; Sun is the scene's true light source; Saturn has a tilted transparent procedural ring.
- Layout: planets on distinct concentric orbits (Mercury r=10 → Neptune r=57; Sirius A and Betelgeuse in deep-space regions) so spheres never overlap. Thin glowing cyan orbit rings around the Sun.
- Interactions: click body/label or bottom selector bar (horizontally scrollable on small screens); click vs. orbit-drag distinguished; eased camera fly-in scaled per body; camera follows a selected moving planet; Reset View returns to overview and flattens grid.
- Orbit Motion toggle (top-left) starts/stops orbital movement at Kepler-flavored speeds (inner planets lap outer ones).
- Observer probe: glowing cyan octahedral tethered to selected body by a light-line; Probe Distance slider (1.2–60 radii) moves it radially with ratio + km readout.
- Dilation Lab panel (lower-left, on selection): Play/Pause, Reset Clocks, 1×/100×/10,000× speeds; three live-ticking clocks (Probe, Earth Reference, Jupiter Reference), Time Lag readout with adaptive formatting (ms → µs → scientific), and gravitational redshift z.
- Telemetry HUD: Mass (Earth masses), Radius, Surface Gravity, Escape Velocity, Local Clock Speed; scientific notation for values that would otherwise round to zero (e.g., Betelgeuse g = 5.7790×10⁻³ m/s²).
- Warped wireframe spacetime grid beneath scene; scales with body mass; flattens on reset.

## Decisions, constraints & rationale

- Stack: Vite + React, Tailwind, lucide-react (per `.bolt/prompt`); Three.js is the only added dependency.
- User supplied exact mass/radius/Schwarzschild-radius dataset; all values now match it (verified within 0.005%). Physics formulas: g = GM/r², v_e = √(2GM/r), Δt′ = Δt√(1 − Rs/r), z = (1 − Rs/r)^(−1/2) − 1.
- NaN guard: dilation factor clamps ratio = max(0.000001, 1 − rs/r) so √ never fails, even at the Sun's surface.
- Orbit logic lives in Scene.tsx directly (a separate module attempt was abandoned); scene objects must clean up on unmount — React StrictMode double-mount previously duplicated floating labels.
- Bodies have no `color` field; selector dots use a palette. Procedural textures chosen to avoid asset dependencies; per-frame recompute only for the three stars.
- Build + typecheck passing at end of Part 4.

## Open questions & assumptions

- User hasn't visually confirmed the render: orbit speeds, probe glow brightness, cloud density, ring tilt, and per-body framing may need tuning (assistant offered to adjust).
- Scope of Part 5+ unknown (more bodies, more physics, education features?).
- Assumed mobile/PWA usability matters (installability, pinch-zoom); not yet user-confirmed.