import assert from 'node:assert/strict'
import test from 'node:test'

import { computeGrid, MIN_ROW_HEIGHT, type Placeable } from '../src/lib/layout-engine.ts'
import { readSnapshot, snapshotFiles } from './snapshots.ts'

/** Points totals in, one placeable per total, in the order given. */
const table = (...points: number[]): Placeable[] => points.map((p) => ({ points: p }))

/** Synthetic edge cases independent of the current season. */
const LATE_SEASON = [97, 78, 75, 73, 68, 65, 62, 57, 54, 52, 50, 49, 47, 45, 43, 40, 37, 33, 28, 22]
const EARLY_SEASON = [7, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2]

test('one row per point value, occupied or not, highest first', () => {
  const grid = computeGrid(table(...EARLY_SEASON), 800)

  // 7 down to 2 inclusive, so six rows, and every one of them is occupied here.
  assert.equal(grid.rows.length, 6)
  assert.equal(grid.spread, 5)
  assert.deepEqual(
    grid.rows.map((row) => row.points),
    [7, 6, 5, 4, 3, 2],
  )
  assert.deepEqual(
    grid.rows.map((row) => row.teams.length),
    [1, 3, 4, 6, 4, 2],
  )
})

test('unoccupied point values still get a row', () => {
  const grid = computeGrid(table(97, 78, 77), 800)

  // 97 down to 77 is 21 rows, of which 18 are empty. Those empty rows are the
  // 19 point gap, and they are why nothing has to be measured to see it.
  assert.equal(grid.rows.length, 21)
  assert.equal(grid.spread, 20)

  const empty = grid.rows.filter((row) => row.teams.length === 0)
  assert.equal(empty.length, 18)
  assert.deepEqual(
    empty.map((row) => row.points),
    [96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79],
  )

  // Every point value in the range appears exactly once, in descending order.
  assert.deepEqual(
    grid.rows.map((row) => row.points),
    Array.from({ length: 21 }, (_, i) => 97 - i),
  )
})

test('teams sharing a total share a row, in input order', () => {
  const teams = EARLY_SEASON.map((points, i) => ({ points, rank: i + 1 }))
  const grid = computeGrid(teams, 800)

  const ranks = grid.rows.flatMap((row) => row.teams.map((team) => team.rank))
  assert.deepEqual(
    ranks,
    teams.map((team) => team.rank),
  )
})

test('the grid fills exactly the height it is given, until the floor stops it', () => {
  // 97 down to 22 is 76 rows, so the floor bites below 76 * MIN_ROW_HEIGHT.
  const teams = table(...LATE_SEASON)

  for (const height of [76 * MIN_ROW_HEIGHT, 2000, 2400]) {
    const grid = computeGrid(teams, height)
    assert.ok(Math.abs(grid.height - height) < 1e-9, `${height}px grid came to ${grid.height}px`)
    assert.equal(grid.scrolls, false)
  }

  // A six point early season table has height to spare everywhere, so it always
  // fills exactly and never scrolls.
  for (const height of [200, 480, 900, 2400]) {
    const grid = computeGrid(table(...EARLY_SEASON), height)
    assert.ok(Math.abs(grid.height - height) < 1e-9)
    assert.equal(grid.scrolls, false)
  }
  assert.ok(Math.abs(computeGrid(table(...EARLY_SEASON), 900).rowHeight - 150) < 1e-9)
})

test('rows never go below the floor, and the table scrolls instead', () => {
  const teams = table(...LATE_SEASON)
  const exact = 76 * MIN_ROW_HEIGHT

  // One pixel under the point where 76 rows fit at the floor, and the grid
  // stops shrinking: it keeps floor height rows and overflows by a pixel.
  const tight = computeGrid(teams, exact - 1)
  assert.equal(tight.rowHeight, MIN_ROW_HEIGHT)
  assert.equal(tight.height, exact)
  assert.equal(tight.scrolls, true)

  // A laptop is a long way under it, and the answer is the same shape.
  const laptop = computeGrid(teams, 900)
  assert.equal(laptop.rowHeight, MIN_ROW_HEIGHT)
  assert.equal(laptop.height, exact)
  assert.equal(laptop.scrolls, true)
  assert.equal(laptop.height - 900, exact - 900, 'a good part of the table is off screen')

  // Exactly at the floor it fits, and one pixel more starts sharing out again.
  assert.equal(computeGrid(teams, exact).scrolls, false)
  assert.equal(computeGrid(teams, exact).rowHeight, MIN_ROW_HEIGHT)
  assert.ok(computeGrid(teams, exact + 76).rowHeight > MIN_ROW_HEIGHT)
})

test('a small fit tolerance absorbs only a few pixels of total overflow', () => {
  const teams = table(41, 1)
  const fitTolerance = 8

  const fits = computeGrid(teams, 894, MIN_ROW_HEIGHT, fitTolerance)
  assert.equal(fits.height, 894)
  assert.equal(fits.rowHeight, 894 / 41)
  assert.equal(fits.scrolls, false)

  const scrolls = computeGrid(teams, 893, MIN_ROW_HEIGHT, fitTolerance)
  assert.equal(scrolls.height, 902)
  assert.equal(scrolls.rowHeight, MIN_ROW_HEIGHT)
  assert.equal(scrolls.scrolls, true)

  // A small number of rows must still leave room for their contents.
  assert.equal(computeGrid(table(2, 1), 42, MIN_ROW_HEIGHT, fitTolerance).rowHeight, 21)
  assert.equal(computeGrid(table(2, 1), 41, MIN_ROW_HEIGHT, fitTolerance).scrolls, true)
})

test('a league where every team is level is a single row', () => {
  const grid = computeGrid(table(...new Array(20).fill(1)), 800)

  assert.equal(grid.rows.length, 1)
  assert.equal(grid.spread, 0)
  assert.equal(grid.rows[0].points, 1)
  assert.equal(grid.rows[0].teams.length, 20)
  assert.equal(grid.rowHeight, 800)
  assert.equal(grid.height, 800)
  assert.equal(grid.scrolls, false)
})

test('an empty table lays out to nothing rather than throwing', () => {
  const grid = computeGrid([], 800)
  assert.deepEqual(grid.rows, [])
  assert.equal(grid.height, 0)
  assert.equal(grid.rowHeight, 0)
  assert.equal(grid.spread, 0)
})

test('negative point totals are laid out like any other range', () => {
  // No league does this, but nothing in the engine should assume otherwise.
  const grid = computeGrid(table(2, 0, -1), 400)
  assert.deepEqual(
    grid.rows.map((row) => row.points),
    [2, 1, 0, -1],
  )
  assert.equal(grid.rows[1].teams.length, 0)
})

test('every snapshot either fills its container or scrolls, never both', () => {
  const files = snapshotFiles()
  assert.ok(files.length === 6, `expected six leagues, found ${files.length}`)

  for (const file of files) {
    const data = readSnapshot(file)
    const points = data.teams.map((team) => team.points)
    const expectedRows = Math.max(...points) - Math.min(...points) + 1

    // From a phone in landscape with a keyboard up, to a portrait 4K panel.
    for (let height = 120; height <= 2400; height += 1) {
      const grid = computeGrid(data.teams, height)
      const where = `${file} at ${height}px`

      assert.equal(grid.rows.length, expectedRows, `${where} row count`)
      assert.ok(grid.rowHeight >= MIN_ROW_HEIGHT - 1e-9, `${where} row under the floor`)

      if (grid.scrolls) {
        // Scrolling only ever happens at the floor, never at some height in
        // between, so a scrolling table is always as short as it is allowed.
        assert.equal(grid.rowHeight, MIN_ROW_HEIGHT, `${where} scrolls above the floor`)
        assert.ok(grid.height > height, `${where} says it scrolls but fits`)
      } else {
        assert.ok(Math.abs(grid.height - height) < 1e-9, `${where} neither fills nor scrolls`)
      }

      // No team is dropped, duplicated or moved off its own total.
      let seen = 0
      for (const row of grid.rows) {
        seen += row.teams.length
        for (const team of row.teams) assert.equal(team.points, row.points, `${where} misplaced`)
      }
      assert.equal(seen, data.teams.length, `${where} lost teams`)
    }
  }
})
