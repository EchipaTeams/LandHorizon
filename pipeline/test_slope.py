import numpy as np
import pytest
import rasterio
from rasterio.merge import merge
from rasterio.transform import from_origin

import slope


@pytest.mark.parametrize("east, north", [(10, 0), (0, 10), (-5, 5), (0, 0)])
def test_a_ramp_reads_its_own_slope_and_direction(east, north):
    rows, cols = np.mgrid[0:8, 0:8]
    dem = (cols * east - rows * north) * slope.CELL / 100  # north-up: a row further down is further south
    bands = slope.gradient(dem)
    assert bands.shape == (2, 6, 6)  # the outer pixel is dropped
    assert np.allclose(bands[0], east) and np.allclose(bands[1], north)


def test_no_elevation_is_no_slope_never_flat():
    dem = np.zeros((8, 8))
    dem[4, 4] = np.nan
    bands = slope.gradient(dem)
    assert np.isnan(np.hypot(*bands)[3, 2:5:2]).all()  # its neighbours can't be measured (index moved by the border)
    assert np.hypot(*bands)[0, 0] == 0


def test_tiles_meet_without_a_step(tmp_path):
    """A steady ramp across two tiles stays steady when merged with bounds from on_dem_grid()."""
    step, paths = 1 / 3600, []
    for i in (0, 1):  # two 20 px wide tiles that meet at 28 degrees east, laid out like GLO-30
        paths.append(tmp_path / f"{i}.tif")
        tf = from_origin(28 + (20 * i - 20.5) * step, 45 + 19.5 * step, step, step)
        with rasterio.open(paths[-1], "w", driver="GTiff", width=20, height=20, count=1, dtype="float32",
                           crs="EPSG:4326", transform=tf) as dst:
            dst.write(np.tile(np.arange(20, dtype="float32") + 20 * i, (20, 1)), 1)
    wanted = 28 - 12.3 * step, 45 + 3.4 * step, 28 + 11.8 * step, 45 + 14.7 * step
    mosaic, _ = merge(paths, bounds=tuple(map(slope.on_dem_grid, wanted)))
    assert np.all(np.diff(mosaic[0], axis=1) == 1)
