import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ProfileNavigationTarget,
  ProfileSections,
  ProfileSubSheets,
  useProfileController,
} from '../components/profile/ProfileContent';
import { ScreenHeader } from '../components/ui';
import { SPACING, ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';

export default function ProfileScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const controller = useProfileController({
    onNavigate: (target: ProfileNavigationTarget) => {
      navigation.navigate(target);
    },
  });

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader title={controller.t.profile.title} />
        <ProfileSections controller={controller} />
      </ScrollView>

      <ProfileSubSheets controller={controller} useNativeModal />
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      flexGrow: 1,
    },
  });
}
