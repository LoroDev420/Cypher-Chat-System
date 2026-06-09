// Cryptography helper using Web Crypto API
// This provides End-to-End Encryption (E2EE) for chat messages.

function generateIv(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(12));
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Derives a strong AES-GCM CryptoKey from a user-provided password and room ID (as salt).
 */
export async function deriveKey(password: string, roomId: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(roomId), // Using roomId as salt makes exactly same password unique per room
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(text: string, key: CryptoKey): Promise<{ encryptedContent: string; iv: string }> {
  const enc = new TextEncoder();
  const iv = generateIv();
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(text)
  );

  return {
    encryptedContent: bufferToBase64(ciphertext),
    iv: bufferToBase64(iv.buffer)
  };
}

export async function decryptText(encryptedContentBase64: string, ivBase64: string, key: CryptoKey): Promise<string> {
  const ciphertext = base64ToBuffer(encryptedContentBase64);
  const iv = base64ToBuffer(ivBase64);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      ciphertext
    );
    const dec = new TextDecoder();
    return dec.decode(decrypted);
  } catch (err) {
    console.error('Decryption failed, wrong key or corrupted message');
    throw new Error('Failed to decrypt message. Make sure your room password is correct.');
  }
}
