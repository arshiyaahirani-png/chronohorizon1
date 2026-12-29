# ChronoHorizon methodology

## Computed quantities

- The Schwarzschild radius is computed in SI units as `r_s = 2GM/c²`.
- Outside that radius, the static-observer clock-rate factor is `sqrt(1 - r_s/r)`. At the horizon the implementation returns a zero limiting factor; inside it marks the static-observer model as unavailable and returns zero rather than implying a physical stationary clock.
- In the main view's **Dilation Lab**, choosing **Live body** computes the factor from the selected scene body's SI mass and the probe radius in body radii. Choosing **Solar Star**, **Wolf-Rayet Progenitor**, **Millisecond Pulsar**, or **Sagittarius A* reference** uses the four entries in `src/physics/stars.ts`; that preset's radius slider is in Schwarzschild radii and can cross the horizon. Both paths use `src/physics/schwarzschild.ts`, so the radius, `t₀/t_f`, regime badge, and warning update together.
- Preset radius sweeps use a point-mass Schwarzschild diagnostic. For extended stars, radii below the stellar surface are not a stellar-interior solution; the catalog does not model stellar structure or dynamically collapse the preset.
- Probe and far-clock estimates in the Dilation Lab integrate their respective rates over simulation time. They are illustrative elapsed times based on the selected static Schwarzschild factor, not a model of an observer's full trajectory.
- The main telemetry panel's surface clock rate also uses the Schwarzschild helper. Its other SI quantities (surface gravity and escape speed) use Newtonian formulas.
- Star presets provide reference masses and radii for a solar-type star, Wolf-Rayet progenitor, millisecond pulsar, and Sagittarius A*. The progenitor and pulsar values are representative models, not object-specific measurements.

## Approximations and limitations

- The time-dilation calculation uses the non-rotating, spherically symmetric Schwarzschild metric. It does not account for spin, charge, orbital motion, local matter, or a full relativistic observer trajectory.
- The Black Hole Lab's **Visual / Lab Modes** selector (`Sagittarius A*`, `M87*`, `Cygnus X-1`, `Solar Star`, `Earth + Aero`, and `Black Hole Star`) chooses scene targets. Its compact target-statistics card derives SI values from the target data, but its moving scene, camera-distance clock telemetry, and collapse scrubber use stylized scene units and do not call the live-body probe calculation above.
- Three.js body sizes, scene distances, collapse visuals, accretion structures, and lensing-like effects are stylized and rescaled for legibility. **Earth + Aero**, TDE streams, jets, and the collapse animation are visual demonstrations, not fluid, stellar-evolution, or relativistic simulations. The renderer does not integrate null geodesics or perform full general-relativistic raytracing.
- **Wormhole** mouths, throat, and transit are visualizations only. Traversable wormholes remain hypothetical, and the visualization does not solve Einstein's field equations or model a physical exotic-matter distribution.
- MediaPipe hand tracking is opt-in. If camera access or tracking is unavailable, mouse and touch remain available; the shared camera controller stops its media tracks when disabled or cleaned up.
