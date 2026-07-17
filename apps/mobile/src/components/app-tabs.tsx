import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useColorScheme } from 'react-native';

import { Colors, INK_SOLID } from '@/constants/theme';
import { t } from '@/lib/i18n';

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  // Onglet sélectionné teinté à l'identité (au lieu du bleu système iOS) :
  // icône ET libellé, lisibles en clair (vert sapin) comme en sombre (crème).
  const selected = scheme === 'dark' ? Colors.dark.text : INK_SOLID;

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      iconColor={{ selected }}
      labelStyle={{ selected: { color: selected } }}>
      {/* Icônes distinctes par onglet : SF Symbols sur iOS, symboles Material
          (`md`) sur Android — l'ancien fallback `src` resservait la même image
          sur quatre onglets faute de SF Symbols. */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('nav.explore')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'map', selected: 'map.fill' }}
          md="map"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="favoris">
        <NativeTabs.Trigger.Label>{t('nav.favorites')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'star', selected: 'star.fill' }}
          md="star"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="mes-traces">
        <NativeTabs.Trigger.Label>{t('nav.myTrails')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'location', selected: 'location.fill' }}
          md="my_location"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="trips">
        <NativeTabs.Trigger.Label>{t('nav.trips')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'backpack', selected: 'backpack.fill' }}
          md="backpack"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profil">
        <NativeTabs.Trigger.Label>{t('nav.profile')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person', selected: 'person.fill' }}
          md="person"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
