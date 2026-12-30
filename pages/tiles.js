/* nfox 1
description: squares that turn when they are touched
*/
/* drawing


        ####  ####  ####  ####
        ####  ####  ####  ####

        ####  ####  ####  ####
        ####  ####  ####  ####

        ####  ####  ####  ####
        ####  ####  ####  ####

        ####  ####  ####  ####
        ####  ####  ####  ####

        ####  ####  ####  ####
        ####  ####  ####  ####



        touch a square

*/
// Each square is cut in two, and turns when it is touched. Its neighbours follow.
const shapes = [
    ["████", "    "],
    ["██  ", "██  "],
    ["    ", "████"],
    ["  ██", "  ██"],
]
const turns = Array.from({ length: 5 }, () => [0, 0, 0, 0])
const column = x => (x - 8) / 6
const row = y => Math.floor((y - 2) / 3)

const turn = (x, y) => {
    if (turns[y]?.[x] !== undefined) turns[y][x] = (turns[y][x] + 1) % 4
}

touch("####", (t, x, y) => {
    const [a, b] = [Math.floor(column(x)), row(y)]
    turn(a, b)
    turn(a - 1, b)
    turn(a + 1, b)
    turn(a, b - 1)
    turn(a, b + 1)
})

show("####", (t, x, y) => shapes[turns[row(y)][column(x)]][(y - 2) % 3])
ink("####", (t, x, y) => (column(x) + row(y)) % 2 ? 15 + 16 * 4 : 4 + 16 * 15)
ink("touch a square", 8)

palette[4] = [54, 14, 10]
palette[15] = [60, 57, 50]

// When nobody touches them, one turns now and then.
every(16000, t => {
    if (t > 0) turn(Math.floor(Math.random() * 4), Math.floor(Math.random() * 5))
})
