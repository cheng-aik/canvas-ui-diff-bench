# Changelog

All notable changes to **Canvas UI Diff Bench** are documented in this file.

## [1.0.0] - 2026-11-29

### Added
- Luminance Structural Similarity Index (`computeLuminanceSsim`) scoring in `[0, 1]` for objective image fidelity evaluation.
- 8-connected component spatial clustering (`detectMismatchClusters`) for automated visual regression bounding-box detection.
- Markdown grading rubric table exporter (`generateMarkdownRubricReport`) with pipe delimiter escaping.
- Localized bounding-box pixel mismatch percentage computation (`computeRegionMismatchPercent`).

### Performance & Fixes
- Cached offscreen `ImageData` buffers in `DiffStage` to maintain 60 FPS during split-curtain scrubbing and annotation drag.
- Clamped bounding-box coordinates to canvas boundaries to prevent row-wrap artifacts.

## [0.5.0] - 2026-11-18

### Added
- Dual-layer HTML5 Canvas 2D synthetic UI fixtures, split-curtain clipping wipe, onion-skin alpha mode, and Euclidean ΔRGB heatmap engine.
