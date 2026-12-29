// What the browser has where it makes sound, and that TypeScript does not know.
declare class AudioWorkletProcessor {
    readonly port: MessagePort;
}
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;
