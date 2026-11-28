/**
 * Off-grid core: everything that is real in the demo, with no UI and no browser APIs.
 *
 *   morse -> frame (300 bytes + CRC-32) -> Reed-Solomon shards (4 + 8) -> paper slab
 *
 * The same modules power the website and the examples/ scripts.
 */
export * from './morse.ts'
export * from './crc32.ts'
export * from './frame.ts'
export * from './order.ts'
export * from './reedSolomon.ts'
export * from './slab.ts'
