/* nfox 1
description: six strings that ring under a finger
*/
/* drawing

  bells

  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||
  ||||||||||||||||||||||||||||||||||||

  go over the strings

*/
// Six strings, one every six columns. Each rings when a finger goes over it.
const notes = [220, 261.6, 293.7, 329.6, 392, 440]
const struck = notes.map(() => -1e9)

const string = x => (x - 2) % 6 === 2 ? (x - 4) / 6 : -1

drag("", (t, x) => {
    const n = string(x)
    if (n >= 0 && n < 6) struck[n] = t
})

// A bell is a wave that fades. A second one, higher, fades faster.
audio = t => {
    let sum = 0
    for (let n = 0; n < 6; n++) {
        const age = t - struck[n]
        if (age < 0 || age > 24000) continue
        const turns = notes[n] * age / 8000 * Math.PI * 2
        sum += Math.sin(turns) * Math.exp(-age / 5000) + Math.sin(turns * 2.76) * Math.exp(-age / 1200) / 2
    }
    return 128 + Math.max(-1, Math.min(1, sum / 3)) * 127
}

show("|", (t, x, y) => {
    const n = string(x)
    if (n < 0) return " "
    const age = t - struck[n]
    if (age > 16000) return "│"
    return Math.sin(age / 200 + y) * Math.exp(-age / 6000) > 0.25 ? "║" : "│"
})
ink("|", (t, x) => t - struck[string(x)] < 6000 ? 14 : 6)
ink("bells", 15)
ink("go over the strings", 8)

palette[6] = [28, 24, 20]
palette[14] = [63, 50, 24]
