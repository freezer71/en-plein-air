import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { CloseIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Champ de date optionnel : sur iOS, calendrier inline dans une sheet ; sur
 * Android, la boîte de dialogue native du système. La valeur circule en
 * « AAAA-MM-JJ » (format de l'API) ; vide = pas de date. Une croix efface la date.
 */
export function DateField({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.block}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <View style={styles.row}>
        <Pressable
          onPress={() => setOpen(true)}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[styles.field, { borderColor: theme.contour }]}>
          <ThemedText themeColor={value ? 'text' : 'textSecondary'}>
            {value ? formatDateFR(value) : t('trips.pickDate')}
          </ThemedText>
        </Pressable>
        {value !== '' && (
          <Pressable
            onPress={() => onChange('')}
            testID={testID ? `${testID}-clear` : undefined}
            accessibilityRole="button"
            accessibilityLabel={t('trips.clearDate')}
            style={[styles.clear, { borderColor: theme.contour }]}>
            <CloseIcon size={14} color={theme.textSecondary} />
          </Pressable>
        )}
      </View>

      {/* Android : la boîte de dialogue native du système, montée à la volée
          et refermée dès la sélection (ou l'annulation). */}
      {open && Platform.OS === 'android' && (
        <DateTimePicker
          value={value ? parseYMD(value) : new Date()}
          mode="date"
          minimumDate={new Date()}
          testID={testID ? `${testID}-picker` : undefined}
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === 'set' && date) onChange(toYMD(date));
          }}
        />
      )}

      {/* iOS : calendrier inline présenté dans une sheet. */}
      {Platform.OS === 'ios' && (
        <Modal
          visible={open}
          transparent
          animationType="slide"
          onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
          <ThemedView style={styles.sheet} testID={testID ? `${testID}-picker` : undefined}>
            <DateTimePicker
              value={value ? parseYMD(value) : new Date()}
              mode="date"
              display="inline"
              locale="fr-FR"
              minimumDate={new Date()}
              onChange={(_event, date) => {
                if (date) onChange(toYMD(date));
                setOpen(false);
              }}
            />
            <Button
              label={t('outing.close')}
              variant="ghost"
              fullWidth
              onPress={() => setOpen(false)}
              testID={testID ? `${testID}-close` : undefined}
            />
          </ThemedView>
        </Modal>
      )}
    </View>
  );
}

function parseYMD(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
}

function toYMD(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « mer. 15 juil. 2026 » — lisible, sans ambiguïté de format. */
function formatDateFR(value: string): string {
  return parseYMD(value).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  block: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  field: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radii.field,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  clear: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  sheet: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
});
