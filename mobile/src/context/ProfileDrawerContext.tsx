import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

interface ProfileDrawerContextValue {
  isOpen: boolean;
  openProfileDrawer: () => void;
  closeProfileDrawer: () => void;
}

const ProfileDrawerContext = createContext<ProfileDrawerContextValue>({
  isOpen: false,
  openProfileDrawer: () => {},
  closeProfileDrawer: () => {},
});

export function ProfileDrawerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const openProfileDrawer = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeProfileDrawer = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      isOpen,
      openProfileDrawer,
      closeProfileDrawer,
    }),
    [isOpen, openProfileDrawer, closeProfileDrawer],
  );

  return (
    <ProfileDrawerContext.Provider value={value}>
      {children}
    </ProfileDrawerContext.Provider>
  );
}

export function useProfileDrawer(): ProfileDrawerContextValue {
  return useContext(ProfileDrawerContext);
}
