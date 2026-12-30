#!/bin/bash
# Replace main/ on the screenshots branch. Run via publish-screenshots.sh.
# Usage: update-baseline-screenshots.sh <dir of PNGs>

set -euo pipefail

rm -rf -- main
mkdir -p -- main
cp -- "$1"/*.png main/
