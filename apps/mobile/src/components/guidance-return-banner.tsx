import { StyleSheet, View } from 'react-native';

import { formatDistanceM, type OutingMarker } from '@epa/core';
import {
  CampIcon,
  CloseIcon,
  NavigationIcon,
  PeopleIcon,
  PhotoIcon,
  PinIcon,
  TentIcon,
  WaterIcon,
  type IconProps,
} from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ON_INK, Spacing } from '@/constants/theme';
import { t } from '@/lib/i18n';

/**
 * Cible du mode « cap sur un point » : marqueur perso (supprimable) ou POI du
 * sentier (eau/camp OSM, spot bivouac suggéré — id null, non supprimable).
 *
 * SOURCE UNIQUE, consommée par l'écran de guidage (`sortie/[slug].tsx`) : le
 * type et l'icône vivent avec le bandeau qui les affiche, pas dans la route.
 */
export type ReturnTarget =
  | OutingMarker
  | { id: null; kind: 'eau' | 'camp' | 'spot'; name: string; lat: number; lng: number };

/**
 * Icône du marqueur ou de la cible selon son type.
 * SOURCE UNIQUE, consommée par l'écran de guidage (marqueurs de la carte et
 * feuille de pose) autant que par le bandeau ci-dessous.
 */
export function markerIcon(kind: ReturnTarget['kind'], props: IconProps) {
  switch (kind) {
    case 'tente':
      return <TentIcon {...props} />;
    case 'amis':
      return <PeopleIcon {...props} />;
    case 'vue':
      return <PhotoIcon {...props} />;
    case 'eau':
      return <WaterIcon {...props} />;
    case 'camp':
      return <CampIcon {...props} />;
    case 'spot':
      return <TentIcon {...props} />;
    default:
      return <PinIcon {...props} />;
  }
}

export interface GuidanceReturnBannerProps {
  target: ReturnTarget;
  /** Distance à vol d'oiseau vers la cible — null tant qu'aucun fix GPS. */
  distanceM: number | null;
  /**
   * Cap écran vers la cible (degrés), quantifié par l'écran pour ne pas
   * re-rendre à chaque micro-variation de boussole. null = cap inconnu.
   */
  rotationDeg: number | null;
  onClose: () => void;
}

/**
 * Bandeau du mode « retour au point » : on s'écarte volontairement du tracé
 * (balade autour du camp, aller à l'eau) et c'est ce point-là, pas le sentier,
 * qu'il faut retrouver. Aplat encre pour se distinguer des alertes blaze.
 *
 * Pas de suppression ici : elle se fait par appui long sur le marqueur de la
 * carte — un bouton poubelle à côté du bandeau se déclenchait par mégarde en
 * marchant.
 */
export function GuidanceReturnBanner({
  target,
  distanceM,
  rotationDeg,
  onClose,
}: GuidanceReturnBannerProps) {
  return (
    <View style={styles.banner} testID="return-banner">
      {markerIcon(target.kind, { size: 18, color: ON_INK })}
      <ThemedText
        type="smallBold"
        style={styles.text}
        numberOfLines={1}
        testID="return-distance">
        {t('outing.backToMarker', {
          name: target.name,
          distance: distanceM == null ? '…' : formatDistanceM(distanceM),
        })}
      </ThemedText>
      {/* Largeur réservée même sans cap : le bandeau ne se réorganise pas. */}
      <View
        style={[
          styles.bearing,
          rotationDeg == null
            ? styles.bearingHidden
            : { transform: [{ rotate: `${rotationDeg}deg` }] },
        ]}
        testID="return-bearing">
        <NavigationIcon size={22} color={ON_INK} />
      </View>
      <PressableScale
        onPress={onClose}
        haptic="selection"
        testID="return-close"
        accessibilityRole="button"
        accessibilityLabel={t('outing.stopReturn')}
        style={styles.close}>
        <View style={styles.closeBadge}>
          <CloseIcon size={18} color={ON_INK} />
        </View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    // Facture du bandeau retour de l'écran, reprise à l'identique.
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(30, 58, 43, 0.95)', // fixe : aplat encre INK_SOLID, invariant clair/sombre
    shadowColor: '#000000', // fixe : ombre portée
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  // Texte sur l'aplat encre : blanc dans les deux thèmes.
  text: {
    flex: 1,
    color: ON_INK,
  },
  bearing: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bearingHidden: {
    opacity: 0,
  },
  /*
   * Cible tactile de 44 pt — une croix se touche en marchant, gants compris —
   * SANS épaissir le bandeau : les marges négatives font déborder le Pressable
   * dans le padding, si bien que la hauteur totale reste celle de l'écran
   * (34 + 2 × 10 = 54). La pastille visible, elle, garde ses 34 pt.
   * Les -5 valent (44 - 34) / 2 : les changer désaligne la pastille.
   */
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: -5,
    marginRight: -5,
  },
  // Voile clair sur l'aplat encre : sans lui, la croix blanche flotte sans
  // affordance alors que c'est le seul contrôle du bandeau.
  closeBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)', // fixe : voile semi-transparent sur l'encre
  },
});
