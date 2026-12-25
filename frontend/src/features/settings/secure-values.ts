import * as SecureStore from 'expo-secure-store';

/** Values held in the phone's encrypted key store. */
export const secureValues = {
  get: (name: string) => SecureStore.getItemAsync(name),
  set: (name: string, value: string) => SecureStore.setItemAsync(name, value),
  remove: (name: string) => SecureStore.deleteItemAsync(name),
};
