/**
 * Bytes in base64url without padding (RFC 4648 §5), the one encoding the page and the Workers write
 * bytes in where text is wanted: a layout carried in a link, the PKCE verifier and its challenge,
 * the App's signed claims, the sealed session, a nonce.
 */
export function base64url(bytes: Uint8Array): string {
  // In parts: a call takes only so many arguments, and a layout can have more bytes than that.
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 0x2000)
    parts.push(String.fromCharCode(...bytes.subarray(at, at + 0x2000)));
  return btoa(parts.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
