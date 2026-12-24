import React, { useRef, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { THEME_IDS } from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { calendar } from '../../utils/bsCalendar';
import { CalendarFilter } from '../../utils/calendarRange';
import { AppIcon } from '../ui/AppIcon';
import { Action, Choice, useInk } from './Controls';
import type { ToolbarProps } from './CalendarToolbar';
import { normalizeSearch } from './format';

export type Panel = 'profile' | 'filter' | 'search' | 'month';
type Props = ToolbarProps & { panel?: Panel; close: () => void; restore: () => void };

function Preferences() {
  const { user } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { themeId, setThemeId, colors } = useTheme();
  const labels = [t.profile.themeCrimson, t.profile.themePaper, t.profile.themeDark, t.profile.themeOcean, t.profile.themeTulsi];
  return (
    <>
      <Text style={{ color: colors.textPrimary, fontSize: 18 }}>{user?.first_name || user?.username}</Text>
      <Text style={{ color: colors.textSecondary, marginVertical: 10 }}>{t.profile.language}</Text>
      {(['en', 'ne'] as const).map(lang => (
        <Choice key={lang} label={lang === 'en' ? t.profile.english : t.profile.nepali}
          active={language === lang} onPress={() => setLanguage(lang)} />
      ))}
      <Text style={{ color: colors.textSecondary, marginVertical: 10 }}>{t.profile.appearance}</Text>
      {THEME_IDS.map((id, i) => (
        <Choice key={id} label={labels[i]} active={themeId === id} onPress={() => setThemeId(id)} />
      ))}
    </>
  );
}

function Picker({ grid, copy, jump, close, stacked }: Props) {
  const [year, setYear] = useState(grid.bsYear);
  const ink = useInk();
  return (
    <>
      <Text style={{ color: ink.textSecondary }}>{copy.c.year}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: calendar.maxYear - calendar.minYear + 1 }, (_, i) => calendar.minYear + i).map(y => (
          <View key={y} style={{ width: stacked ? '50%' : '25%' }}>
            <Choice active={year === y} label={copy.number(y)} onPress={() => setYear(y)} />
          </View>
        ))}
      </View>
      <Text style={{ color: ink.textSecondary, marginVertical: 10 }}>{copy.c.month + ' · ' + copy.number(year)}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
          <View key={month} style={{ width: stacked ? '100%' : '50%' }}>
            <Choice active={grid.bsYear === year && grid.bsMonth === month}
              label={copy.month(month)} onPress={() => { jump({ year, month }); close(); }} />
          </View>
        ))}
      </View>
    </>
  );
}

function Search({ festivals, status, copy, explore, close }: Props) {
  const [query, setQuery] = useState('');
  const ink = useInk();
  const results = festivals.filter(f => normalizeSearch([f.name_en, f.name_ne, f.slug, f.bs_year, f.date_start]
    .join(' ')).includes(normalizeSearch(query)));
  return (
    <>
      <TextInput accessibilityLabel={copy.c.search} placeholder={copy.t.common.search} value={query}
        onChangeText={setQuery} placeholderTextColor={ink.textSecondary}
        style={{ color: ink.textPrimary, borderColor: ink.textSecondary, borderWidth: 1, borderRadius: 10,
          paddingHorizontal: 12, minHeight: 48, fontSize: 16, marginBottom: 12 }} />
      {status !== 'ready' || !results.length
        ? <Text style={{ color: ink.textSecondary }}>{status === 'ready' ? copy.c.noneFound : copy.c[status]}</Text>
        : results.map(f => (
          <Action key={f.id} onPress={() => { close(); explore(f); }}
            style={{ alignItems: 'flex-start', paddingVertical: 8 }}>
            <Text style={{ color: ink.link, fontWeight: '700' }}>{copy.name(f)}</Text>
            <Text style={{ color: ink.textSecondary }}>{copy.c.starting.replace('{date}', f.date_start)}</Text>
          </Action>
        ))}
    </>
  );
}

export function CalendarSheet(props: Props) {
  const { panel, copy: { t, c }, filter, changeFilter, close, restore } = props;
  const ink = useInk();
  const insets = useSafeAreaInsets();
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  const titles = { profile: t.profile.title, filter: t.festivals.filterByTradition, month: t.festivals.selectMonthYear, search: c.search };
  return (
    <Modal visible={!!panel} transparent animationType="none" onRequestClose={close} onDismiss={restore}
      onShow={() => { if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus'); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: ink.modalBackdrop, paddingTop: insets.top + 12, justifyContent: 'flex-end' }}>
        <View accessibilityViewIsModal onAccessibilityEscape={close} style={{ maxHeight: '100%', paddingHorizontal: 18,
          paddingBottom: insets.bottom + 12, paddingTop: 10, backgroundColor: ink.surface,
          borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Text ref={heading} accessibilityRole="header" style={{ flex: 1, color: ink.textPrimary, fontSize: 19, fontWeight: '700' }}>
              {panel && titles[panel]}
            </Text>
            <Action accessibilityLabel={t.common.close} onPress={close}><AppIcon name="close" /></Action>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {panel === 'month' && <Picker {...props} />}
            {panel === 'profile' && <Preferences />}
            {panel === 'search' && <Search {...props} />}
            {panel === 'filter' && (Object.keys(t.festivals.traditions) as CalendarFilter[]).map(key => (
              <Choice key={key} active={filter === key}
                label={key === 'all' ? t.festivals.allTraditions : t.festivals.traditions[key]}
                onPress={() => { changeFilter(key); close(); }} />
            ))}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
