import { SearchArea } from "./types"

export function isAreaEnabled(area: SearchArea, currentArea: SearchArea) {
  return area === "all" || area === currentArea
}

/**
 * Global search is mounted on every page, so an area is only queried once
 * something is typed: results are never shown for an empty search box.
 */
export function shouldSearchArea(
  search: string | undefined,
  currentArea: SearchArea,
  area: SearchArea
) {
  return !!search?.trim() && isAreaEnabled(currentArea, area)
}
