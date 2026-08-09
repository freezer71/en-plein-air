import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { unblockAuthor, useBlockedAuthors } from '@/features/moderation/api';
import { useBlockedAuthorsStore } from '@/features/moderation/blocked-authors';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

const MIN_PASSWORD = 12;

/** Traduit un code d'erreur serveur en message, avec repli générique. */
function errorMessage(code: string): string {
  return t(`auth.errors.${code}`, { defaultValue: t('auth.errors.unknown') });
}

/**
 * Gestion de compte : nom d'affichage, mot de passe (comptes avec mot de passe
 * seulement) et suppression définitive (RGPD). La suppression se confirme par
 * saisie in-app (« SUPPRIMER »), sans Alert natif — plus robuste en a11y/tests.
 */
export default function AccountScreen() {
  const theme = useTheme();
  const user = useSession((s) => s.user);
  const updateProfile = useSession((s) => s.updateProfile);
  const changePassword = useSession((s) => s.changePassword);
  const deleteAccount = useSession((s) => s.deleteAccount);

  // Auteurs masqués (guideline App Store 1.2) : la liste vient du serveur, le
  // store local reflète le changement immédiatement dans les listes affichées.
  const { data: blocked, reload: reloadBlocked } = useBlockedAuthors(user != null);
  const blockedAuthors = blocked ?? [];
  const forgetBlock = useBlockedAuthorsStore((s) => s.unblock);
  const handleUnblock = async (ownerId: string) => {
    const ok = await unblockAuthor(ownerId);
    if (!ok) {
      showToast(t('report.blockError'), 'error');
      return;
    }
    forgetBlock(ownerId);
    reloadBlocked();
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, color: theme.text, borderColor: theme.contour },
  ];
  const cardStyle = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
  ];

  // Section « Mes informations »
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Section « Mot de passe »
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Section « Zone de danger » — la confirmation se fait dans une modale
  // ouverte par le bouton, plutôt qu'en saisie inline dans la carte.
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleting, setDeleting] = useState(false);

  const openDeleteModal = () => {
    setDeleteInput('');
    setDeleteModalOpen(true);
  };
  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteModalOpen(false);
    setDeleteInput('');
  };

  if (!user) {
    // Écran atteint uniquement connecté ; garde-fou de typage / navigation directe.
    return <ThemedView style={styles.container} />;
  }

  const saveInfo = async () => {
    const name = displayName.trim();
    if (!name || savingInfo) return;
    setSavingInfo(true);
    setInfoError(null);
    const err = await updateProfile(name);
    setSavingInfo(false);
    if (err) {
      setInfoError(errorMessage(err));
    } else {
      showToast(t('account.saved'), 'success');
    }
  };

  const savePassword = async () => {
    if (savingPassword) return;
    if (newPassword !== confirmPassword) {
      setPasswordError(t('account.passwordMismatch'));
      return;
    }
    if (newPassword.length < MIN_PASSWORD) {
      setPasswordError(errorMessage('weak_password'));
      return;
    }
    setSavingPassword(true);
    setPasswordError(null);
    const err = await changePassword(currentPassword, newPassword);
    setSavingPassword(false);
    if (err) {
      setPasswordError(errorMessage(err));
    } else {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(t('account.passwordChanged'), 'success');
    }
  };

  const confirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    const ok = await deleteAccount();
    if (ok) {
      router.dismissTo('/');
    } else {
      setDeleting(false);
    }
  };

  const deleteEnabled = deleteInput === t('account.deleteConfirmWord');

  return (
    <ThemedView style={styles.container}>
      <Contours />
      <KeyboardAvoidingView
        style={styles.avoider}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SafeAreaView style={styles.safe} edges={['bottom']}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {/* Mes informations */}
            <View style={cardStyle}>
              <ThemedText type="subtitle">{t('account.infoSection')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('account.infoDescription')}
              </ThemedText>

              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('auth.labels.email')}
                </ThemedText>
                <TextInput
                  style={[...inputStyle, styles.inputDisabled]}
                  value={user.email}
                  editable={false}
                  selectTextOnFocus={false}
                  testID="account-email"
                />
              </View>

              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('account.displayName')}
                </ThemedText>
                <TextInput
                  style={inputStyle}
                  placeholder={t('auth.displayName')}
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  // Pseudo, pas identité civile (cf. auth-form.tsx).
                  textContentType="nickname"
                  autoComplete="nickname"
                  value={displayName}
                  onChangeText={setDisplayName}
                  testID="account-display-name"
                />
              </View>

              {infoError && (
                <ThemedText type="smallBold" style={{ color: theme.blaze }}>
                  {infoError}
                </ThemedText>
              )}

              <Button
                label={t('account.save')}
                onPress={() => void saveInfo()}
                loading={savingInfo}
                disabled={!displayName.trim()}
                testID="account-save-info"
              />
            </View>

            {/* Mot de passe — masqué pour les comptes OAuth-only. */}
            {user.hasPassword && (
              <View style={cardStyle}>
                <ThemedText type="subtitle">{t('account.passwordSection')}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('account.passwordDescription')}
                </ThemedText>

                <View style={styles.field}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('account.currentPassword')}
                  </ThemedText>
                  <TextInput
                    style={inputStyle}
                    placeholder={t('account.currentPassword')}
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={Platform.OS === 'android' ? 'password' : 'off'}
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                    testID="account-current-password"
                  />
                </View>

                <View style={styles.field}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('account.newPassword')}
                  </ThemedText>
                  <TextInput
                    style={inputStyle}
                    placeholder={t('account.newPassword')}
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={Platform.OS === 'android' ? 'new-password' : 'off'}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    testID="account-new-password"
                  />
                </View>

                <View style={styles.field}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('account.confirmPassword')}
                  </ThemedText>
                  <TextInput
                    style={inputStyle}
                    placeholder={t('account.confirmPassword')}
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={Platform.OS === 'android' ? 'new-password' : 'off'}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    testID="account-confirm-password"
                  />
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('auth.passwordHint')}
                  </ThemedText>
                </View>

                {passwordError && (
                  <ThemedText type="smallBold" style={{ color: theme.blaze }}>
                    {passwordError}
                  </ThemedText>
                )}

                <Button
                  label={t('account.save')}
                  onPress={() => void savePassword()}
                  loading={savingPassword}
                  disabled={!currentPassword || !newPassword || !confirmPassword}
                  testID="account-save-password"
                />
              </View>
            )}

            {/* Auteurs masqués : le masquage doit rester réversible sans quoi
                il enfermerait l'utilisateur dans sa propre décision. */}
            <View style={cardStyle} testID="account-blocked-authors">
              <ThemedText type="subtitle">{t('account.blockedSection')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('account.blockedDescription')}
              </ThemedText>
              {blockedAuthors.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {t('account.blockedEmpty')}
                </ThemedText>
              ) : (
                blockedAuthors.map((author) => (
                  <View key={author.ownerId} style={styles.blockedRow}>
                    <ThemedText type="small" style={styles.blockedLabel}>
                      {t('account.blockedAt', {
                        date: new Date(author.blockedAt).toLocaleDateString('fr-FR'),
                      })}
                    </ThemedText>
                    <Button
                      label={t('account.unblock')}
                      variant="ghost"
                      size="sm"
                      onPress={() => void handleUnblock(author.ownerId)}
                      testID={`account-unblock-${author.ownerId}`}
                    />
                  </View>
                ))
              )}
            </View>

            {/* Zone de danger — un simple bouton ouvre la modale de confirmation. */}
            <View style={[cardStyle, { borderColor: theme.blaze }]}>
              <ThemedText type="subtitle" style={{ color: theme.blaze }}>
                {t('account.dangerSection')}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('account.deleteWarning')}
              </ThemedText>
              <Button
                label={t('account.delete')}
                variant="danger"
                onPress={openDeleteModal}
                testID="account-delete-open"
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>

      {/* Modale de confirmation : saisir « SUPPRIMER » puis supprimer définitivement. */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeDeleteModal}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={t('account.cancel')}
            onPress={closeDeleteModal}
          />
          <ThemedView
            type="backgroundElement"
            style={[styles.modalCard, { borderColor: theme.blaze }]}
            testID="account-delete-modal">
            <ThemedText type="subtitle" style={{ color: theme.blaze }}>
              {t('account.delete')}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('account.deleteWarning')}
            </ThemedText>

            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('account.deleteConfirmLabel')}
              </ThemedText>
              <TextInput
                style={inputStyle}
                placeholder={t('account.deleteConfirmWord')}
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                autoFocus
                value={deleteInput}
                onChangeText={setDeleteInput}
                testID="account-delete-input"
              />
            </View>

            <Button
              label={deleting ? t('account.deleting') : t('account.deleteConfirm')}
              variant="danger"
              onPress={() => void confirmDelete()}
              loading={deleting}
              disabled={!deleteEnabled}
              testID="account-delete-confirm"
            />
            <Button
              label={t('account.cancel')}
              variant="ghost"
              onPress={closeDeleteModal}
              disabled={deleting}
              testID="account-delete-cancel"
            />
          </ThemedView>
        </KeyboardAvoidingView>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  avoider: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontFamily: Fonts.sans,
    fontSize: 15,
  },
  inputDisabled: {
    opacity: 0.6,
  },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  blockedLabel: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
});
