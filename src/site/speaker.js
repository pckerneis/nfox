// Plays sound in the browser (C10 to C13).

import { Sound } from "../shell/sound.js";

/** How long after its last sound a page is taken as silent, in milliseconds. */
const SILENT = 1000;

/**
 * An iPhone in silent mode plays only what is a "playback", which stops the music of other apps (C13).
 * @param {"playback" | "auto"} type
 */
function playAs(type) {
    const { audioSession } = /** @type {{ audioSession?: { type: string } }} */ (navigator);
    if (audioSession && audioSession.type !== type) audioSession.type = type;
}

export class Speaker {
    /** @private @type {AudioContext | null} */
    context = null;
    /** @private @type {AudioWorkletNode | null} */
    node = null;
    /** @private @type {Sound | null} */
    sound = null;
    /** @private Whether this browser cannot play. */
    failed = false;
    /** @private When a page with sound was last there. */
    last = Number.NEGATIVE_INFINITY;

    /** The person did something: browsers allow no sound before (C12). */
    wake() {
        // The music that the person started again since then goes on.
        if (performance.now() - this.last > SILENT) playAs("auto");
        if (this.context) {
            // A phone stops it when it rings, for example.
            if (this.context.state !== "running") this.context.resume().catch(() => {});
            return;
        }
        const context = new AudioContext({ latencyHint: "interactive" });
        this.context = context;
        context.audioWorklet.addModule(new URL("queue.js", import.meta.url)).then(
            () => {
                this.node = new AudioWorkletNode(context, "queue", { numberOfInputs: 0, outputChannelCount: [1] });
                this.node.connect(context.destination);
                this.sound = new Sound(context.sampleRate);
            },
            () => {
                this.failed = true;
            },
        );
    }

    /** Whether the person did nothing yet: a page with sound asks for a gesture (E23). */
    get isMute() {
        return this.context === null;
    }

    /** For a page with sound that starts: `Infinity` while what is played is lost (C12). Before the person does something, nothing waits. */
    open() {
        this.beHeard();
        if (!this.context || this.failed) return 0;
        return this.node && this.context.state === "running" ? 0 : Infinity;
    }

    /** @private */
    beHeard() {
        this.last = performance.now();
        playAs("playback");
    }

    /** @param {Uint8Array} bytes */
    play(bytes) {
        if (!this.node || !this.sound || this.context?.state !== "running") return;
        this.beHeard();
        const samples = this.sound.convert(bytes);
        this.node.port.postMessage(samples, [samples.buffer]);
    }
}
