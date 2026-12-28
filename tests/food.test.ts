import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INGREDIENTS } from '../src/lib/data.ts'
import { notFood } from '../src/lib/food.ts'

describe('only food', () => {
  it('turns away what nobody eats', () => {
    const not = ['Washing-up liquid', 'nappies', 'toilet roll', 'Kitchen Foil', 'shampoo', 'Coconut Milk Body Wash', 'cat food', 'Dog Dental Sticks', 'Limescale Remover Toilet Cleaner', 'bin bags', 'Vitamin C', 'High Strength Vitamin B Complex', 'Cold & Flu Relief', 'birthday card', 'Lemon Washing Up Liquid', 'AA batteries']
    expect(not.filter((n) => !notFood(n))).toEqual([])
    expect([notFood('Platinum Plus', 'Fairy'), notFood('Original Beauty Bar', 'Dove'), notFood('Tablets')]).toEqual([true, true, true])
  })
  it('keeps food with a name like something else', () => {
    const food = ['Fairy Cakes', 'Strawberry Pencils', 'Hot Dog Rolls', 'Candy Floss', 'Vitamin D Mushrooms', 'Orange Juice with Added Vitamin C', 'Charcoal Cooked Chicken Kebabs', 'Garlic Bulb', 'Coffee Capsules', 'Fish Fingers with Omega 3', 'Cotton Candy Grapes', 'Paper-Thin Ham', 'Kettle Chips', 'Fruit Tea', 'Cheese Straws', 'Cream', 'Mug Cake Mix', 'Cooking Spray']
    expect(food.filter((n) => notFood(n))).toEqual([])
  })
  it('never turns away anything the dinners use', () => { expect(INGREDIENTS.filter((i) => [i.one, i.many, i.id.replace(/-/g, ' ')].some((n) => n && notFood(n))).map((i) => i.id)).toEqual([]) })
  it('has left nothing like that in the shops’ lists', () => {
    const left = readdirSync('public/items').flatMap((f) => readFileSync(`public/items/${f}`, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('|')).filter(([, name, brand]) => notFood(name, brand)).map(([, name]) => name))
    expect(left).toEqual([])
  })
})
