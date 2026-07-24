import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Platform, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import {
  REPORT_REASONS,
  blockAuthor,
  reportTrail,
  type ReportReason,
} from '@/features/moderation/api';
import { useBlockedAuthorsStore } from '@/features/moderation/blocked-authors';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

/**
 * Recours sur un sentier publié par quelqu'un d'autre : le signaler, ou masquer
 * tous les contenus de son auteur. Exigé par l'App Store (guideline 1.2) dès
 * lors que du contenu d'utilisateur est visible par d'autres.
 *
 * Le signalement est ouvert sans compte ; le masquage, lui, est rattaché à un
 * compte et redirige donc vers la connexion.
 */
export function TrailModeration({ slug, ownerId }: { slug: string; ownerId: string }) {
  const theme = useTheme();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const rememberBlock = useBlockedAuthorsStore((s) => s.block);

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const close = () => {
    setOpen(false);
    setReason(null);
    setComment('');
  };

  const submit = async () => {
    if (!reason) return;
    setSending(true);
    const ok = await reportTrail(slug, reason, comment);
    setSending(false);
    close();
    showToast(ok ? t('report.sent') : t('report.error'), ok ? 'success' : 'error');
  };

  const confirmBlock = () => {
    if (!signedIn) {
      router.push('/login');
      return;
    }
    Alert.alert(t('report.blockConfirmTitle'), t('report.blockConfirmMessage'), [
      { text: t('report.cancel'), style: 'cancel' },
      {
        text: t('report.blockConfirm'),
        style: 'destructive',
        onPress: () => void runBlock(),
      },
    ]);
  };

  const runBlock = async () => {
    setBlocking(true);
    const ok = await blockAuthor(ownerId);
    setBlocking(false);
    if (!ok) {
      showToast(t('report.blockError'), 'error');
      return;
    }
    // Le store fait disparaître l'auteur des listes déjà chargées (et du cache
    // hors ligne) sans attendre un rechargement serveur.
    rememberBlock(ownerId);
    showToast(t('report.blockDone'), 'success');
    router.back();
  };

  return (
    <View style={styles.actions} testID="trail-moderation">
      <Button
        label={t('report.title')}
        variant="ghost"
        fullWidth
        onPress={() => setOpen(true)}
        testID="trail-report"
      />
      <Button
        label={t('report.blockAuthor')}
        variant="ghost"
        fullWidth
        loading={blocking}
        onPress={confirmBlock}
        testID="trail-block-author"
      />

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={close}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={t('report.cancel')}
            onPress={close}
          />
          <ThemedView
            type="backgroundElement"
            style={[styles.card, { borderColor: theme.contour }]}
            testID="trail-report-modal">
            <ThemedText type="subtitle">{t('report.title')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('report.intro')}
            </ThemedText>

            <ThemedText type="small" themeColor="textSecondary">
              {t('report.reasonLabel')}
            </ThemedText>
            <View style={styles.reasons}>
              {REPORT_REASONS.map((value) => {
                const selected = reason === value;
                return (
                  <PressableScale
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    haptic="selection"
                    onPress={() => setReason(value)}
                    testID={`report-reason-${value}`}
                    style={[
                      styles.reason,
                      {
                        borderColor: selected ? theme.blaze : theme.contour,
                        backgroundColor: selected ? theme.backgroundSelected : 'transparent',
                      },
                    ]}>
                    <ThemedText type="small">{t(`report.reasons.${value}`)}</ThemedText>
                  </PressableScale>
                );
              })}
            </View>

            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('report.commentLabel')}
              </ThemedText>
              <TextInput
                style={[
                  styles.input,
                  { borderColor: theme.contour, color: theme.text },
                ]}
                placeholder={t('report.commentPlaceholder')}
                placeholderTextColor={theme.textSecondary}
                value={comment}
                onChangeText={setComment}
                maxLength={500}
                multiline
                testID="report-comment"
              />
            </View>

            <Button
              label={t('report.submit')}
              onPress={() => void submit()}
              loading={sending}
              disabled={!reason}
              testID="report-submit"
            />
            <Button
              label={t('report.cancel')}
              variant="ghost"
              onPress={close}
              disabled={sending}
              testID="report-cancel"
            />
          </ThemedView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: Spacing.two,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  reasons: {
    gap: Spacing.two,
  },
  reason: {
    borderWidth: 1,
    borderRadius: Radii.field,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    borderWidth: 1,
    borderRadius: Radii.field,
    padding: Spacing.three,
    minHeight: 80,
    textAlignVertical: 'top',
  },
});
