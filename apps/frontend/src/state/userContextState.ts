import { createContext, useContext } from 'react';

import type { UserProfile, FilePathConfig } from '@zahnerflow/types';
export type { FilePathConfig } from '@zahnerflow/types';
export type User = UserProfile;

export interface UserContextValue {
  currentUser: string;
  currentProfileId: string;
  setCurrentUser: (user: string) => void;
  users: User[];
  usersLoadError: string | null;
  createUser: (userData: { user: string; email?: string }) => Promise<User>;
  deleteUser: (profile: User) => Promise<boolean>;
  filePathConfig: FilePathConfig;
  setFilePathConfig: (config: FilePathConfig, options?: { persist?: boolean }) => void;
  clearSample: () => void;
  currentUserAvatar: string;
  setCurrentUserAvatar: (avatar: string) => void;
}

export const UserContext = createContext<UserContextValue | undefined>(undefined);

export const useUser = (): UserContextValue => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};
