/* nfox 1
description: where nfox starts
*/
/* drawing

  n    f    o    x
 ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░

  A page is a drawing in characters,
  and code that brings it to life.

  Touch one of these:

    [ tide ]    lines, slowly
    [ tiles ]   a square, and its turns
    [ bells ]   sound, with a finger
    [ steps ]   arrows, and one key

  And make yours, with two others:

    [ draw ]    its characters
    [ code ]    what they do

  opened ### times on this device

 ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
*/
memory.times = (memory.times ?? 0) + 1

for (const name of ["tide", "tiles", "bells", "steps", "draw", "code"]) {
    touch(`[ ${name} ]`, `/${name}`)
    ink(`[ ${name} ]`, 15)
}
show("###", memory.times)
ink("###", 11)

// A light goes along the two lines.
const shades = " ░▒▓█▓▒░"
show("░", (t, x, y) => shades[Math.floor(x / 5 - t / 2000 + y) & 7])
ink("░", 3)
