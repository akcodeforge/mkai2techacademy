export const MAX_UPI_PROOF_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Validates actual binary file signature (magic bytes) to prevent spoofed MIME types.
 */
export function detectImageSignature(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

/**
 * Validates uploaded UPI proof image size, MIME type, and binary file signature.
 */
export function validateUpiProofBuffer(params: {
  buffer: Buffer;
  declaredMime: string;
}): { mime: string; sizeBytes: number } {
  const { buffer, declaredMime } = params;

  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded payment proof file is empty.');
  }

  if (buffer.length > MAX_UPI_PROOF_BYTES) {
    throw new Error('Payment proof file exceeds the maximum allowed size of 2 MB.');
  }

  if (!ALLOWED_MIME_TYPES[declaredMime]) {
    throw new Error('Unsupported file type. Only PNG, JPEG, and WEBP screenshots are allowed.');
  }

  const detected = detectImageSignature(buffer);
  if (!detected || detected.mime !== declaredMime) {
    throw new Error('File signature verification failed: Uploaded file does not match its declared image format.');
  }

  return {
    mime: detected.mime,
    sizeBytes: buffer.length,
  };
}
