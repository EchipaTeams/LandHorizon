"""Slope: how steep the land is and which way it faces, for the AOI, as a local COG (the solar track).

hand.tif can't give this: it holds the height above the nearest drainage, not the elevation. This reads the Copernicus
DEM GLO-30 (30 m, public COGs) over HTTP, only the AOI's window, and writes data/processed/slope.tif:

  uv run python pipeline/slope.py

Two bands on a 30 m UTM 35N grid, in percent (metres per 100 m), to 0.1: "east" is how much the land rises towards the
east and "north" towards the north (grid axes, under 1 degree off true north here). The slope is the length of the two
together, and the land faces the way it falls. NaN = no data.
GLO-30 is a surface model: trees, buildings and embankments read as slope.
Data: Copernicus DEM, (c) DLR e.V. and Airbus Defence and Space GmbH, provided under COPERNICUS by the EU and ESA.
"""
import math

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform_bounds

import flood_common

# ponytail: north/east hemispheres only, which covers Romania.
URL = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM/"
       "Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM.tif")
CELL = 30  # m, the DEM's own resolution
OUT = flood_common.OUT / "slope.tif"


def on_dem_grid(v: float) -> float:
    """The DEM pixel edge nearest to v, in degrees. merge() shifts tiles against each other when its bounds are off the
    pixel grid, which made a false step in the slope where two tiles meet (28°E)."""
    return (round(v * 3600) - 0.5) / 3600  # 1 arcsecond pixels, centred on whole degrees


def gradient(dem: np.ndarray) -> np.ndarray:
    """(east, north) rise in percent of a north-up DEM in metres, by central differences. The outer pixel is dropped:
    it has no neighbour on one side."""
    south, east = np.gradient(dem, CELL)  # rows run from north to south
    return np.round(np.stack([east, -south])[:, 1:-1, 1:-1] * 100, 1).astype("float32")


def main():
    tf, width, height = flood_common.grid()  # the AOI at 10 m; the same area at 30 m, plus one pixel on every side
    left, top = tf.c - CELL, tf.f + CELL
    width, height = math.ceil(width * flood_common.SCALE / CELL) + 2, math.ceil(height * flood_common.SCALE / CELL) + 2
    grid = from_origin(left, top, CELL, CELL)
    lon0, lat0, lon1, lat1 = transform_bounds(flood_common.CRS, "EPSG:4326", left, top - height * CELL,
                                              left + width * CELL, top)
    lon0, lat0, lon1, lat1 = map(on_dem_grid, (lon0 - 0.01, lat0 - 0.01, lon1 + 0.01, lat1 + 0.01))
    urls = [URL.format(lat=lat, lon=lon)  # one tile per 1°x1° cell, named by its south-west corner
            for lat in range(math.floor(lat0), math.ceil(lat1)) for lon in range(math.floor(lon0), math.ceil(lon1))]
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"):
        mosaic, mosaic_tf = merge(urls, bounds=(lon0, lat0, lon1, lat1), nodata=float("nan"))
    dem = np.full((height, width), np.nan, dtype="float32")
    reproject(mosaic[0], dem, src_transform=mosaic_tf, src_crs="EPSG:4326", src_nodata=float("nan"),
              dst_transform=grid, dst_crs=flood_common.CRS, dst_nodata=float("nan"), resampling=Resampling.bilinear)
    bands = gradient(dem)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(OUT, "w", driver="COG", dtype="float32", count=2, crs=flood_common.CRS, width=width - 2,
                       height=height - 2, transform=from_origin(left + CELL, top - CELL, CELL, CELL),
                       nodata=float("nan"), compress="deflate") as dst:
        dst.write(bands)
        dst.descriptions = ("east", "north")
        dst.update_tags(source="Copernicus DEM GLO-30", units="percent")
    steep = np.hypot(*bands)
    print(f"wrote {OUT} ({width - 2}x{height - 2} px) from {len(urls)} tiles; slope %: median {np.nanmedian(steep):.1f}, "
          f"95th percentile {np.nanpercentile(steep, 95):.1f}, NaN {np.isnan(steep).mean():.1%}")


if __name__ == "__main__":
    main()
