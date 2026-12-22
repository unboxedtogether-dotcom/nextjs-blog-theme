// Identity calls shared by every page. AuthProvider (loaded once, in _app)
// fills these in, so page bundles do not each carry the Identity library.
export const identity = {
  refreshSession: async () => null,
  logout: async () => {},
};
