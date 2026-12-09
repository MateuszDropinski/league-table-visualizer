/*
  The points axis layout engine.

  The axis is a grid, not a stack. Every point value between the leader's total
  and the last team's total gets its own row of exactly the same height, whether
  or not a team holds it. A gap is not a spacer between rows, it is simply the
  run of empty rows where nobody scored that many points, which is what makes
  distance readable with no proportional maths at all: three empty rows is three
  points, everywhere, always.

  Deliberately pure and free of React, the DOM and the standings type, so it can
  be unit tested in node and driven from a ResizeObserver by the table UI.

  Rows have a nominal floor to keep team names readable. A wide spread
  on a short screen therefore overflows, and the page scrolls.
*/

/** Anything with a points total can be laid out. Standings rows are the usual input. */
export interface Placeable {
  points: number
}

/**
 * The default row floor, which keeps a crest and name readable. A small
 * desktop fit tolerance can absorb a few pixels of total overflow.
 *
 * At the 12px type floor in `row-metrics.ts`, a name uses about 16.2px of
 * height. The rest leaves room for padding and row dividers.
 */
export const MIN_ROW_HEIGHT = 22

export interface GridRow<T> {
  /** The point total this row stands for, occupied or not. */
  points: number
  /**
   * Teams on exactly this total, in input order. Empty for a point value no
   * team holds, which still gets a row of its own.
   */
  teams: T[]
}

export interface Grid<T> {
  /** One per point value, from the leader's total down to the last team's. */
  rows: GridRow<T>[]
  /** Uniform across every row. */
  rowHeight: number
  /** Points from the leader to the last team, which is one less than the row count. */
  spread: number
  /** What the grid occupies. Greater than the container height when it scrolls. */
  height: number
  /** True when the grid is taller than the viewport. */
  scrolls: boolean
}

/**
 * Builds the grid for one league at one container height.
 *
 * `availableHeight` is the viewport, since nothing sits above or below the
 * table and the table is what the page is.
 *
 * `fitTolerance` is the maximum total overflow rows can absorb by shrinking
 * up to one pixel each. Larger overflows keep the nominal row floor and scroll.
 */
export function computeGrid<T extends Placeable>(
  teams: readonly T[],
  availableHeight: number,
  minimumRowHeight = MIN_ROW_HEIGHT,
  fitTolerance = 0,
): Grid<T> {
  if (teams.length === 0) {
    return { rows: [], rowHeight: 0, spread: 0, height: 0, scrolls: false }
  }

  const byPoints = new Map<number, T[]>()
  let top = -Infinity
  let bottom = Infinity

  for (const team of teams) {
    const existing = byPoints.get(team.points)
    if (existing) existing.push(team)
    else byPoints.set(team.points, [team])

    if (team.points > top) top = team.points
    if (team.points < bottom) bottom = team.points
  }

  // Inclusive of both ends, so a league whose leader and last team share a
  // total is one row rather than none.
  const rowCount = top - bottom + 1
  const minimumHeight = Math.max(MIN_ROW_HEIGHT, minimumRowHeight) * rowCount
  const tolerance = Math.min(fitTolerance, rowCount)
  const height = minimumHeight > availableHeight + tolerance ? minimumHeight : availableHeight

  const rows: GridRow<T>[] = []
  for (let points = top; points >= bottom; points -= 1) {
    rows.push({ points, teams: byPoints.get(points) ?? [] })
  }

  return {
    rows,
    rowHeight: height / rowCount,
    spread: top - bottom,
    height,
    scrolls: height > availableHeight,
  }
}
