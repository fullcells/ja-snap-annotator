import type { PhoneticToken } from '../types';

// Implemented by the build-time index generator.
export function spellings(text: string): [parts: PhoneticToken, gloss?: string][];
export type AlignedReading = [surface: string, offset: number, reading: string, inflects: number];
export function fragments(chars: string): AlignedReading[];
