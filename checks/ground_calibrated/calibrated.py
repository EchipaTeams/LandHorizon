"""CHECK (better ground motion, step 2): do EGMS Calibrated (L2b) points land inside the plots Ortho leaves unknown?

Nothing in the API changes here: this only counts L2b measurement points inside plots, per satellite track.

Definitions, fixed on 4 Dec 2026 before the first run (before any L2b file was opened):
  data      EGMS Calibrated (L2b), downloaded by hand from EGMS Explorer into data/raw/egms_l2b/: every burst of one
            ascending track (58) and one descending track (109) that intersects the AOI (pipeline/flood_common.py).
            The release, tracks and burst IDs are printed from the file names. Column names and the coordinate
            system are read from the files themselves, not assumed.
  tracks    kept apart throughout: ascending and descending are never combined, averaged or compared as one number.
            Within a track, points that appear in two overlapping bursts are counted once (same pid, else the same
            position), and the number dropped is reported.
  values    mean_velocity is along the satellite's line of sight (LOS), not vertical. It is reported as LOS per track
            and never as velocity_mm_yr; nothing is converted to vertical.
  covered   a plot is covered by a track only if it lies wholly inside the union of that track's burst footprints
            (from the zip's own metadata if it has one, else the CDSE burst catalogue footprint of the same burst).
            A plot outside is "not covered", never "0 points".
  inside    points inside the plot; "deep" = points at least 15 m inside the edge (point positions are good to
            about 8-12 m). Reported: plots with >= 1 and >= 3 points, inside and deep, per track.
  Ortho     next to it, the Ortho cells with data whose centre is inside the same plot (the API's rule, ground.tif).
  unknown   the API's rule on ground.tif: no inside cell with data, or fewer than half of them (GROUND_MIN_SHARE).
  plots     data/sample/plots.geojson, reported apart (chosen by hand); and the 500 random cropland squares of step 1,
            made by checks/ground_nearby/nearby.py with the same seed (0): area uniform 1-10 ha, sides along the
            EPSG:3035 grid, centre uniform in the AOI, at least 90 % WorldCover class 40, square and 500 m around it
            inside the AOI. Only the squares covered by at least one track are counted; how many is reported.
  points in unknown plots, per track: the WorldCover class under each point, and the quantiles of
            temporal_coherence, mean_velocity (LOS) and mean_velocity_std.

Pass mark for option A, proposed 4 Dec 2026 before the first run (NOT yet agreed with the lead):
  at least 30 % of the unknown cropland squares covered by at least one track have 3 or more deep points
  (at least 15 m inside the edge) on at least one track.

Not done here, on purpose: no all_touched=True, no borrowing of the nearest value, no change to GROUND_MIN_SHARE,
api/main.py or the contract.

  uv run python checks/ground_calibrated/calibrated.py
  uv run python checks/ground_calibrated/calibrated.py --seed 1

Needs data/processed/ground.tif, worldcover.tif and the L2b zips (or their CSVs) in data/raw/egms_l2b/. Writes the
squares, their counts and the points inside plots into run/ next to this file (not to be pushed).
"""
