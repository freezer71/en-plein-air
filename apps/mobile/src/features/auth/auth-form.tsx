import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { CheckIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Format email basique : présence d'un « @ » et d'un point dans le domaine. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** CGU consultables sans quitter l'app (navigateur in-app), comme en profil. */
const TERMS_URL = 'https://enpleinair.koumalabs.org/cgu';

/** Formulaire commun aux écrans de connexion et d'inscription — même carte que le site. */
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const theme = useTheme();
  const { login, register, errorCode } = useSession();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // Erreurs de validation client, sous le champ concerné (les erreurs API
  // restent gérées par `errorCode` → auth.errors.*).
  const [fieldErrors, setFieldErrors] = useState<{
    email?: boolean;
    password?: boolean;
    terms?: boolean;
  }>({});

  // Chaînage clavier : « suivant » descend d'un champ, « valider » soumet.
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  // `errorCode` est global à la session : on l'efface à l'entrée sur le
  // formulaire pour ne pas afficher l'erreur héritée de l'écran précédent.
  // Le passage connexion ↔ inscription remonte une instance fraîche
  // (`router.replace` entre /login et /register), donc les erreurs locales
  // repartent déjà de zéro sans reset explicite.
  useEffect(() => {
    useSession.setState({ errorCode: null });
  }, [mode]);

  const submit = async () => {
    // Validation client à la soumission seulement — sans court-circuiter la
    // validation serveur, qui reste la référence en cas de succès local.
    const emailValid = EMAIL_RE.test(email.trim());
    const passwordValid = mode === 'login' || password.length >= 12;
    const termsValid = mode === 'login' || termsAccepted;
    if (!emailValid || !passwordValid || !termsValid) {
      setFieldErrors({
        email: !emailValid,
        password: !passwordValid,
        terms: !termsValid,
      });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    const ok =
      mode === 'login'
        ? await login(email.trim(), password)
        : await register(email.trim(), password, displayName.trim());
    setBusy(false);
    if (ok) {
      // Inscription : le compte n'est pas encore ouvert (202, email à vérifier),
      // on enchaîne sur l'écran de saisie du code plutôt que de fermer la modale.
      if (mode === 'register') {
        router.push('/verifier-email');
      } else {
        router.dismissTo('/');
      }
      return;
    }
    // Connexion refusée pour email non vérifié : on redirige vers la vérification
    // (le store a mémorisé `pendingEmail`). On relit l'état frais post-action.
    if (mode === 'login' && useSession.getState().errorCode === 'email_not_verified') {
      router.push('/verifier-email');
    }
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
          {/* Scrollable : clavier ouvert ou fenêtre iPad, la carte dépasse la
              hauteur disponible et le bas du formulaire deviendrait
              inatteignable. `handled` garde les taps (afficher, CGU, valider)
              actifs sans devoir fermer le clavier d'abord. */}
          <ScrollView
            contentContainerStyle={styles.centered}
            keyboardShouldPersistTaps="handled"
            testID="auth-scroll">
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
                <View style={styles.field}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('auth.labels.displayName')}
                  </ThemedText>
                  <TextInput
                    style={inputStyle}
                    placeholder={t('auth.displayName')}
                    placeholderTextColor={theme.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    // Pseudo, pas identité civile : on ne veut ni la
                    // capitalisation d'un prénom, ni l'autofill du nom réel.
                    textContentType="nickname"
                    autoComplete="nickname"
                    returnKeyType="next"
                    onSubmitEditing={() => emailRef.current?.focus()}
                    value={displayName}
                    onChangeText={setDisplayName}
                    testID="auth-displayName"
                  />
                </View>
              )}

              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('auth.labels.email')}
                </ThemedText>
                <TextInput
                  ref={emailRef}
                  style={inputStyle}
                  placeholder={t('auth.email')}
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  spellCheck={false}
                  textContentType="emailAddress"
                  keyboardType="email-address"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  value={email}
                  onChangeText={setEmail}
                  testID="auth-email"
                />
                {fieldErrors.email && (
                  <ThemedText type="small" style={{ color: theme.blaze }}>
                    {t('auth.validation.email')}
                  </ThemedText>
                )}
              </View>

              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('auth.labels.password')}
                </ThemedText>
                <View style={styles.passwordWrap}>
                  <TextInput
                    ref={passwordRef}
                    style={[...inputStyle, styles.passwordInput]}
                    placeholder={t('auth.password')}
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry={!showPassword}
                    // Pas de textContentType côté iOS : `newPassword` impose
                    // l'overlay « mot de passe fort » et `password` détourne le
                    // premier tap vers l'AutoFill (focus avalé, constaté sur
                    // simulateur iOS 26). iOS détecte de toute façon le champ
                    // sécurisé et propose l'enregistrement au trousseau à la
                    // soumission. L'autofill Android garde ses hints.
                    autoComplete={
                      Platform.OS === 'android'
                        ? mode === 'login'
                          ? 'password'
                          : 'new-password'
                        : 'off'
                    }
                    returnKeyType="go"
                    onSubmitEditing={() => void submit()}
                    value={password}
                    onChangeText={setPassword}
                    testID="auth-password"
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={t(showPassword ? 'auth.hidePassword' : 'auth.showPassword')}
                    testID="auth-toggle-password"
                    hitSlop={8}
                    style={styles.passwordToggle}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {t(showPassword ? 'auth.hide' : 'auth.show')}
                    </ThemedText>
                  </Pressable>
                </View>
                {fieldErrors.password && (
                  <ThemedText type="small" style={{ color: theme.blaze }}>
                    {t('auth.validation.password')}
                  </ThemedText>
                )}
                {mode === 'register' && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('auth.passwordHint')}
                  </ThemedText>
                )}
              </View>

              {/* Acceptation explicite des CGU : preuve de consentement (RGPD
                  art. 7) et engagement sur les règles de contenu exigé par
                  l'App Store pour tout service qui publie du contenu. */}
              {mode === 'register' && (
                <View style={styles.terms}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: termsAccepted }}
                    accessibilityLabel={`${t('auth.termsAccept')} ${t('auth.termsLink')}`}
                    onPress={() => setTermsAccepted((v) => !v)}
                    hitSlop={8}
                    testID="auth-terms"
                    style={styles.termsRow}>
                    <View
                      style={[
                        styles.checkbox,
                        {
                          borderColor: termsAccepted ? theme.blaze : theme.contour,
                          backgroundColor: termsAccepted ? theme.blaze : 'transparent',
                        },
                      ]}>
                      {termsAccepted && <CheckIcon size={14} color="#ffffff" />}
                    </View>
                    <ThemedText type="small" style={styles.termsText}>
                      {t('auth.termsAccept')} {t('auth.termsLink')}
                    </ThemedText>
                  </Pressable>
                  {/* Lien à part, hors de la zone qui coche : un tap destiné à
                      lire les CGU ne doit pas cocher la case par accident. */}
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void openBrowserAsync(TERMS_URL)}
                    hitSlop={8}
                    testID="auth-terms-link">
                    <ThemedText
                      type="small"
                      style={[styles.termsLink, { color: theme.blaze }]}>
                      {t('auth.termsRead')}
                    </ThemedText>
                  </Pressable>
                  {fieldErrors.terms && (
                    <ThemedText type="small" style={{ color: theme.blaze }}>
                      {t('auth.validation.terms')}
                    </ThemedText>
                  )}
                </View>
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
                disabled={!email || !password || (mode === 'register' && !termsAccepted)}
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
  terms: {
    gap: Spacing.one,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: Radii.field,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  termsText: {
    flex: 1,
  },
  termsLink: {
    textDecorationLine: 'underline',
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
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  // Réserve la place du bouton Afficher/Masquer à droite du champ.
  passwordInput: {
    paddingRight: 80,
  },
  passwordToggle: {
    position: 'absolute',
    right: Spacing.three,
    height: '100%',
    justifyContent: 'center',
  },
});
