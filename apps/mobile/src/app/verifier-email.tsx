import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

const CODE_LENGTH = 6;

/**
 * Vérification d'email par code à 6 chiffres — étape obligatoire entre
 * l'inscription (ou un login refusé en `email_not_verified`) et l'ouverture de
 * session. Reprend la carte du formulaire d'auth.
 */
export default function VerifyEmailScreen() {
  const theme = useTheme();
  const { verifyEmail, resendVerification, pendingEmail, errorCode } = useSession();

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  // `errorCode` est global à la session : on repart d'une ardoise vierge à
  // l'entrée pour ne pas afficher l'erreur héritée du formulaire précédent.
  useEffect(() => {
    useSession.setState({ errorCode: null });
  }, []);

  const submit = async () => {
    if (!pendingEmail || code.length < CODE_LENGTH || busy) return;
    setBusy(true);
    const ok = await verifyEmail(pendingEmail, code);
    setBusy(false);
    if (ok) router.dismissTo('/');
  };

  const resend = async () => {
    if (!pendingEmail || resending) return;
    setResending(true);
    const ok = await resendVerification(pendingEmail);
    setResending(false);
    if (ok) showToast(t('verifyEmail.resent'), 'success');
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, color: theme.text, borderColor: theme.contour },
  ];

  return (
    <ThemedView style={styles.container}>
      <Contours />
      <KeyboardAvoidingView
        style={styles.avoider}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SafeAreaView style={styles.safe}>
          {/* Scrollable : le champ code est en autoFocus, donc le clavier
              masque déjà une partie de la carte ; sans ce conteneur le bas
              (renvoyer un code, note anti-spam) resterait inatteignable. */}
          <ScrollView
            contentContainerStyle={styles.centered}
            keyboardShouldPersistTaps="handled"
            testID="verify-scroll">
            <View
              style={[
                styles.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
              ]}>
              <View style={styles.cardHeader}>
                <GrBlaze />
                <ThemedText type="title" style={styles.cardTitle}>
                  {t('verifyEmail.title')}
                </ThemedText>
              </View>

              <ThemedText themeColor="textSecondary" style={styles.instructions}>
                {pendingEmail
                  ? t('verifyEmail.instructions', { email: pendingEmail })
                  : t('verifyEmail.instructionsNoEmail')}
              </ThemedText>

              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('verifyEmail.code')}
                </ThemedText>
                <TextInput
                  style={inputStyle}
                  placeholder="000000"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  maxLength={CODE_LENGTH}
                  autoFocus
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                  value={code}
                  onChangeText={setCode}
                  testID="verify-code"
                />
              </View>

              {errorCode && (
                <ThemedText type="smallBold" style={{ color: theme.blaze }}>
                  {t(`auth.errors.${errorCode}`, { defaultValue: t('auth.errors.unknown') })}
                </ThemedText>
              )}

              <Button
                label={t('verifyEmail.submit')}
                onPress={() => void submit()}
                loading={busy}
                disabled={code.length < CODE_LENGTH}
                fullWidth
                testID="verify-submit"
              />

              <Button
                label={t('verifyEmail.resend')}
                variant="ghost"
                size="sm"
                fullWidth
                loading={resending}
                onPress={() => void resend()}
                testID="verify-resend"
              />

              <ThemedText type="small" themeColor="textSecondary" style={styles.spamNote}>
                {t('verifyEmail.checkSpam')}
              </ThemedText>
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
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
  centered: {
    // flexGrow : tant que la carte tient à l'écran elle reste centrée comme
    // avant ; au-delà, la page défile.
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.five,
    gap: Spacing.three,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginBottom: Spacing.two,
  },
  cardTitle: {
    fontSize: 24,
    lineHeight: 30,
  },
  instructions: {
    lineHeight: 22,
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
    fontSize: 20,
    letterSpacing: 8,
  },
  spamNote: {
    textAlign: 'center',
  },
});
