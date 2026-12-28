import { beforeEach, describe, expect, it } from 'vitest'
import { RECIPES } from '../src/lib/data.ts'
import { addWeeks } from '../src/lib/weeks.ts'
import { choose, keep } from '../src/state/actions.ts'
import { canChange, fitIn, nightsOf, planWeek, thisWeek } from '../src/state/house.ts'
import { everyWeek, prefs, setPrefs } from '../src/state/prefs.ts'
import { store } from '../src/state/store.ts'

const week = addWeeks(thisWeek(), 1)
const somali = () => nightsOf(week).filter((n) => n.recipe?.cuisine === 'Somali')
const others = RECIPES.filter((r) => r.cuisine !== 'Somali' && r.mins <= 40 && r.main !== 'beef')
/** A week with nothing Somali in it. */
const plain = () => { for (let d = 0; d < 7; d++) choose(week, String(d), others[d * 9].id) }

describe('a kitchen every week', () => {
  beforeEach(() => { store.write(Object.fromEntries([...Array(7).keys()].map((d) => [`meal:${week}:${d}`, null]))); setPrefs({ shops: ['tesco', 'aldi'], weekly: {}, cuisines: {}, budget: 90 }) })

  it('is in the next plan once you ask for it', () => {
    everyWeek('Somali', [2, 2])
    expect(prefs().weekly).toEqual({ Somali: [2, 2] })
    for (let k = 0; k < 4; k++) { planWeek(week, 'shuffle'); expect(somali().length).toBe(2) }
    everyWeek('Somali')
    expect(prefs().weekly).toEqual({})
  })

  it('stops being one you never want', () => {
    setPrefs({ cuisines: { Somali: 'never', Thai: 'more' } })
    everyWeek('Somali', [1, 2])
    expect(prefs().cuisines).toEqual({ Thai: 'more' })
  })

  it('finds a night for one in a week that’s already planned', () => {
    plain()
    const put = fitIn(week, 'Somali')!
    expect(put.recipe.cuisine).toBe('Somali')
    choose(week, put.slot, put.recipe.id)
    expect(somali().map((n) => n.slot)).toEqual([put.slot])
    // Then there's nothing left to do.
    expect(fitIn(week, 'Somali')).toBeUndefined()
  })

  it('leaves the dinners you’re keeping', () => {
    plain()
    for (let d = 0; d < 7; d++) if (d !== 3) keep(week, String(d), true)
    expect(nightsOf(week).filter(canChange).map((n) => n.slot)).toEqual(['3'])
    expect(fitIn(week, 'Somali')!.slot).toBe('3')
    keep(week, '3', true)
    expect(fitIn(week, 'Somali')).toBeUndefined()
  })
})
