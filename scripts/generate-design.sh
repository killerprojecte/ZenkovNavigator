#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
git clone -q https://github.com/nextlevelbuilder/ui-ux-pro-max-skill.git "$temp/ux"
git -C "$temp/ux" checkout -q d13dcbe5d2ebc8c31b9bc140614fe3ca55e2634f
search="$temp/ux/src/ui-ux-pro-max/scripts/search.py"
python3 "$search" 'minimal monochrome navigation dashboard with orthographic floorplan' --design-system --persist --tokens css --density 7 -p 'ZenkovNavigator' --output-dir "$root"
python3 "$search" 'neutral accessible tabs map controls direct interaction' --stack shadcn >"$root/design-system/zenkovnavigator/SHADCN.md"
python3 "$search" 'touch targets map selection reduced motion and contrast' --domain ux >"$root/design-system/zenkovnavigator/ACCESSIBILITY.md"
