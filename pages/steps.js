/* nfox 1
description: walk to the light, and never twice at the same place
*/
/* drawing
 ┌────────────────────────────────────┐
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 │                                    │
 └────────────────────────────────────┘
  light ###   best ###         x: again
*/
// Walk to the light. The floor remembers where you went, and does not carry you twice.
const [left, top, right, bottom] = [2, 1, 37, 16]
let x, y, dx, dy, walked, light, count, over

const place = () => {
    do light = [left + Math.floor(Math.random() * (right - left + 1)), top + Math.floor(Math.random() * (bottom - top + 1))]
    while (walked.has(light.join()) || (light[0] === x && light[1] === y))
}

const start = () => {
    [x, y, dx, dy] = [19, 8, 0, 0]
    walked = new Map()
    count = 0
    over = false
    place()
}
start()

every(768, () => {
    if (over) {
        if (button.a) start()
        return
    }
    const turn = button.left ? [-1, 0] : button.right ? [1, 0] : button.up ? [0, -1] : button.down ? [0, 1] : null
    if (turn) [dx, dy] = turn
    if (dx === 0 && dy === 0) return
    walked.set([x, y].join(), 40 + count * 8)
    x += dx
    y += dy
    // The floor comes back, later and later.
    for (const [key, life] of walked) life > 1 ? walked.set(key, life - 1) : walked.delete(key)
    if (x < left || x > right || y < top || y > bottom || walked.has([x, y].join())) {
        over = true
        memory.best = Math.max(memory.best ?? 0, count)
    } else if (x === light[0] && y === light[1]) {
        count++
        place()
    }
})

show(" ", (t, cx, cy) => {
    if (cy < top || cy > bottom || cx < left || cx > right) return null
    if (cx === x && cy === y) return over ? ["X", 12] : ["■", 15]
    if (cx === light[0] && cy === light[1]) return [t & 2048 ? "∙" : "•", 14]
    return walked.has([cx, cy].join()) ? ["░", 8] : null
})
show("light ###", () => `light ${count}`)
show("best ###", () => `best ${memory.best ?? 0}`)
ink("x: again", () => over ? 15 : 8)
