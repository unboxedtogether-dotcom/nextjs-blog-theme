import { createContext, useContext } from 'react';

// Kept apart from AuthProvider so pages can read the sign-in state without
// bundling a second copy of the Identity library, which _app already loads.
export const AuthContext = createContext({ user: null, loading: true, member: null, refresh: async () => {}, updateMember: () => {} });

export const useAuth = () => useContext(AuthContext);
