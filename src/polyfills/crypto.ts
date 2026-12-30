/**
 * Crypto polyfill for React Native / Hermes.
 *
 * The `uuid` package (v14) calls `crypto.getRandomValues()` which does not
 * exist in Hermes. This module polyfills it using expo-crypto (bundled in
 * Expo Go — no dev build needed).
 *
 * IMPORTANT: this file must be imported BEFORE any module that imports
 * `uuid` (directly or transitively). The earliest import in the app entry
 * (_layout.tsx) is the correct place.
 *
 * dev-dna trap: "Property 'crypto' doesn't exist" at launch = missing
 * crypto polyfill for uuid in React Native.
 */

import * as expoCrypto from 'expo-crypto';

type TypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array
  | BigInt64Array
  | BigUint64Array;

function getRandomValues<T extends TypedArray>(array: T): T {
  const bytes = expoCrypto.getRandomBytes(array.byteLength);
  new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
  return array;
}

if (typeof globalThis.crypto === 'undefined') {
  (globalThis as Record<string, unknown>).crypto = {};
}

const cryptoObj = globalThis.crypto as Crypto;
if (typeof cryptoObj.getRandomValues !== 'function') {
  cryptoObj.getRandomValues = getRandomValues as Crypto['getRandomValues'];
}

if (typeof cryptoObj.randomUUID !== 'function') {
  cryptoObj.randomUUID = () => {
    const bytes = expoCrypto.getRandomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 1
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}
