import type { LatLng } from '@epa/core';
import { Asset } from 'expo-asset';
import { readAsStringAsync } from 'expo-file-system/legacy';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { CloseIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

// Page maplibre-gl auto-suffisante (terrain 3D + drape ortho IGN), générée par
// scripts/build-three-d.mjs. Chargée en asset local, aucun CDN.
const HTML = require('../../assets/three-d/index.html');

type Props = {
  line: LatLng[];
  fix: LatLng | null;
  course: number | null;
  onClose: () => void;
};

/**
 * Vue 3D scénique plein écran du guidage : vrai relief extrudé rendu par
 * maplibre-gl dans une WebView (le moteur natif MapLibre iOS ne sait pas
 * extruder). En ligne seulement (tuiles élévation + ortho) — l'ouverture est
 * gardée par la connectivité côté guidage ; le 2D reste l'instrument offline.
 */
export function Terrain3DView({ line, fix, course, onClose }: Props) {
  const theme = useTheme();
  const webRef = useRef<WebView>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Charge la page en HTML inline (et non par URI file://) : l'origine reste
  // une origine web ordinaire, ce qui évite d'ouvrir l'accès aux fichiers
  // locaux (allowFileAccess / allowUniversalAccessFromFileURLs) — les tuiles
  // distantes sont servies avec CORS `*`.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const asset = Asset.fromModule(HTML);
        await asset.downloadAsync();
        const content = await readAsStringAsync(asset.localUri ?? asset.uri);
        if (!cancelled) setHtml(content);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Injecte le tracé une fois la carte 3D prête (ou quand il change).
  useEffect(() => {
    if (!ready || line.length === 0) return;
    const coords = JSON.stringify(line.map((p) => [p.lng, p.lat]));
    webRef.current?.injectJavaScript(`window.__setRoute(${coords});true;`);
  }, [ready, line]);

  // Suit la position en continu (les fixes GPS arrivent déjà ~1×/s).
  useEffect(() => {
    if (!ready || !fix) return;
    const bearing = course != null && course >= 0 ? course : -1;
    webRef.current?.injectJavaScript(
      `window.__updatePosition(${fix.lng},${fix.lat},${bearing});true;`,
    );
  }, [ready, fix, course]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data) as { type?: string };
      if (msg.type === 'ready') setReady(true);
      else if (msg.type === 'fatal') setFailed(true);
      // Les erreurs de tuiles isolées (type 'error') ne font pas échouer la
      // vue ; seules une panne de chargement WebView (onError) ou une erreur
      // fatale d'initialisation basculent en repli.
    } catch {
      // message non-JSON ignoré
    }
  };

  return (
    <View style={styles.fill} testID="terrain-3d">
      {html && !failed ? (
        // flex:1 dans le flux normal (et non position absolue) : sinon le
        // viewport de la WebView iOS se fige à une hauteur partielle → moitié
        // noire.
        <WebView
          ref={webRef}
          // Origine https factice : donne à la page une origine web normale
          // pour que les fetch de tuiles (CORS `*`) se comportent comme sur le
          // web, sans accès au système de fichiers.
          source={{ html, baseUrl: 'https://terrain-3d.local/' }}
          originWhitelist={['https://*']}
          style={styles.webview}
          onMessage={onMessage}
          onError={() => setFailed(true)}
          javaScriptEnabled
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          startInLoadingState={false}
        />
      ) : null}

      {(!ready || failed) && (
        <View style={styles.loader} pointerEvents="none">
          {failed ? (
            <ThemedText type="default" style={styles.loaderText}>
              {t('map.view3dError')}
            </ThemedText>
          ) : (
            <ActivityIndicator color="#ffffff" />
          )}
        </View>
      )}

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('map.view3dClose')}
          testID="terrain-3d-close"
          hitSlop={10}
          style={[styles.closeBtn, { backgroundColor: theme.backgroundElement }]}>
          <CloseIcon size={22} color={theme.text} />
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const ABSOLUTE_FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

const styles = StyleSheet.create({
  // fixe : scène 3D (fond, loader et texte de repli restent sur l'aplat sombre).
  fill: { ...ABSOLUTE_FILL, backgroundColor: '#0a100c' },
  webview: { flex: 1, backgroundColor: '#0a100c' },
  loader: {
    ...ABSOLUTE_FILL,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  loaderText: { color: '#ffffff', textAlign: 'center' },
  // Absolu (et non flex) : sinon l'overlay partagerait la hauteur en flex avec
  // la WebView (moitié/moitié).
  overlay: { ...ABSOLUTE_FILL, alignItems: 'flex-end' },
  closeBtn: {
    marginTop: 8,
    marginRight: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});
