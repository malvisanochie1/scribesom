/**
 * Team accounts switch on by themselves once both values are set at build time.
 * Both are public by design; access rules live on the server.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const accounts = {
  url,
  publicKey,
  isEnabled: url.startsWith('https://') && publicKey.length > 0,
};
