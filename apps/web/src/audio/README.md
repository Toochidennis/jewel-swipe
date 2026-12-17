# Original music loop

`music.wav` is Prismline's original eight-bar, 100 BPM composition, generated from
`synthesizeMusic(24000)` in `music.ts`. It contains no third-party samples. Format:
mono PCM16 WAV, 24 kHz, 19.2 seconds, 921,644 bytes. The sample-for-sample unit test
checks it against the source composition (rounded to signed PCM16).

The browser fetches the Vite-hashed asset during page initialization, then uses
asynchronous Web Audio decoding after a trusted gesture. Synthesis is offline so it cannot compete with input or
wait indefinitely for idle callbacks. The existing pause, visibility, mute and
gesture checks still guard playback when decoding finishes.
