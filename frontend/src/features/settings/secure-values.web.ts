/** Browsers have no encrypted key store, so these values last only while the tab is open. */
export const secureValues = {
  get: async (name: string) => sessionStorage.getItem(name),
  set: async (name: string, value: string) => sessionStorage.setItem(name, value),
  remove: async (name: string) => sessionStorage.removeItem(name),
};
