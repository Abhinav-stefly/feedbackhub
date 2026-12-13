const STORAGE_KEY = 'feedbackhub:voter-id';
const VALID = /^[A-Za-z0-9_-]{16,64}$/;

let memoryFallback: string | undefined;

function generate(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** An anonymous random ID for this browser, so a visitor's votes stay recognisable. */
export function getVoterId(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && VALID.test(stored)) return stored;
    const id = generate();
    window.localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    memoryFallback ??= generate();
    return memoryFallback;
  }
}
