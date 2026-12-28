/** Whether somebody's typing, so there's a keyboard on the screen. */
const typing = () => !!document.activeElement?.matches('textarea, input:not([type=range], [type=file], [type=checkbox], [type=radio])')

/**
 * A phone's keyboard covers the bottom of the page and doesn't make it any shorter. This says how much it's covering
 * (`--kb`), and how far up the phone has pushed the page to show what's being typed (`--up`), so panels can stay in
 * what's left.
 */
export function watchKeyboard() {
  const v = window.visualViewport
  const css = document.documentElement.style
  if (!v) return
  // Where the screen ended, and how tall the app was, before the keyboard came up.
  let end = 0, tall = 0
  const look = () => {
    const now = v.offsetTop + v.height, height = document.querySelector<HTMLElement>('.app')?.offsetHeight ?? 0
    if (!typing()) [end, tall] = [now, height]
    // Some browsers do make the page shorter, and somebody who's zoomed in is seeing less of it for another reason.
    const covered = Math.round(end - now - (tall - height)), on = typing() && v.scale < 1.05 && covered > 80
    css.setProperty('--kb', on ? `${covered}px` : '0px')
    css.setProperty('--up', on ? `${Math.round(v.offsetTop)}px` : '0px')
  }
  look()
  v.addEventListener('resize', look)
  v.addEventListener('scroll', look)
  // Some iPhones leave the page part of the way up when the keyboard goes.
  addEventListener('focusout', () => setTimeout(() => { if (!typing()) { window.scrollTo(0, 0); look() } }, 80))
}
