/* nfox 1
description: lines that come and go
*/
/* drawing





















*/
// Lines that come and go. Two waves decide where each cell is, and five characters say how full it is.
const marks = [" ", "·", "─", "═", "█"]

show("", (t, x, y) => {
    const s = t / 8000
    const wave = Math.sin(x / 9 + s / 2) + Math.sin(y / 2.5 - s / 3 + Math.sin(x / 17 - s / 5))
    return marks[Math.max(0, Math.floor(wave * 1.5 + 1.2))]
})
ink("", (t, x, y) => y < 7 ? 1 : y < 14 ? 3 : 7)

palette[1] = [58, 24, 16]
palette[3] = [50, 46, 38]
palette[7] = [20, 28, 36]
palette[0] = [4, 5, 9]
