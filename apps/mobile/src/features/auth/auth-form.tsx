import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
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

/** Formulaire commun aux écrans de connexion et d'inscription — même carte que le site. */
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const theme = useTheme();
  const { login, register, errorCode } = useSession();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);

  // `errorCode` est global à la session : on l'efface à l'entrée sur le
  // formulaire (et au passage connexion ↔ inscription) pour ne pas afficher
  // l'erreur héritée de l'écran précédent.
  useEffect(() => {
    useSession.setState({ errorCode: null });
  }, [mode]);

  const submit = async () => {
    setBusy(true);
    const ok =
      mode === 'login'
        ? await login(email.trim(), password)
        : await register(email.trim(), password, displayName.trim());
    setBusy(false);
    if (ok) router.dismissTo('/');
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
        <SafeAreaView style={styles.centered}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
            ]}>
            <View style={styles.cardHeader}>
              <GrBlaze />
              <ThemedText type="title" style={styles.cardTitle}>
                {t(mode === 'login' ? 'auth.loginTitle' : 'auth.register')}
              </ThemedText>
            </View>

            {mode === 'register' && (
              <TextInput
                style={inputStyle}
                placeholder={t('auth.displayName')}
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="words"
                value={displayName}
                onChangeText={setDisplayName}
                testID="auth-displayName"
              />
            )}
            <TextInput
              style={inputStyle}
              placeholder={t('auth.email')}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              testID="auth-email"
            />
            <TextInput
              style={inputStyle}
              placeholder={t('auth.password')}
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              testID="auth-password"
            />
            {mode === 'register' && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('auth.passwordHint')}
              </ThemedText>
            )}

            {errorCode && (
              <ThemedText type="smallBold" style={{ color: theme.blaze }}>
                {t(`auth.errors.${errorCode}`, {
                  defaultValue: t('auth.errors.unknown'),
                })}
              </ThemedText>
            )}

            <Button
              label={t(mode === 'login' ? 'auth.login' : 'auth.register')}
              onPress={() => void submit()}
              loading={busy}
              disabled={!email || !password}
              fullWidth
              testID="auth-submit"
            />

            <Button
              label={`${t(mode === 'login' ? 'auth.noAccount' : 'auth.haveAccount')} ${t(
                mode === 'login' ? 'auth.register' : 'auth.login',
              )}`}
              variant="ghost"
              size="sm"
              fullWidth
              onPress={() => router.replace(mode === 'login' ? '/register' : '/login')}
            />
          </View>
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
  centered: {
    flex: 1,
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
  input: {
    borderRadius: Radii.field,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontFamily: Fonts.sans,
    fontSize: 15,
  },
});
