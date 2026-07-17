import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { formatDistanceM, formatPlaceContext } from '@epa/core';
import type { Place } from '@/features/geocode/api';
import { useSearchSuggestions } from '@/features/search/use-search-suggestions';
import type { TrailSummary } from '@/features/trails/api';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { t } from '@/lib/i18n';

interface SearchSuggestionsProps {
  query: string;
  onSelectPlace: (place: Place) => void;
  onSelectTrail: (trail: TrailSummary) => void;
}

/**
 * Panneau de suggestions de la recherche unifiée, flottant sous le champ :
 * section « Lieux » (géocodage) puis « Sentiers » (par nom). Ne rend rien
 * tant que la saisie est trop courte.
 */
export function SearchSuggestions({ query, onSelectPlace, onSelectTrail }: SearchSuggestionsProps) {
  const { places, trails, loading, error } = useSearchSuggestions(query);

  if (query.trim().length < 2) return null;

  return (
    <ThemedView type="backgroundElement" style={styles.panel} testID="search-suggestions">
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll}>
        {loading && places.length === 0 && trails.length === 0 ? (
          <View style={styles.stateRow}>
            <ActivityIndicator size="small" />
          </View>
        ) : error ? (
          <View style={styles.stateRow}>
            <ThemedText type="small" themeColor="textSecondary">
              {t('search.error')}
            </ThemedText>
          </View>
        ) : places.length === 0 && trails.length === 0 ? (
          <View style={styles.stateRow}>
            <ThemedText type="small" themeColor="textSecondary">
              {t('search.noResults')}
            </ThemedText>
          </View>
        ) : (
          <>
            {places.length > 0 && (
              <SectionTitle label={t('search.sectionPlaces')} />
            )}
            {places.map((place, index) => (
              <Pressable
                key={`${place.label}-${place.lat}-${place.lng}`}
                onPress={() => onSelectPlace(place)}
                style={styles.row}
                accessibilityRole="button"
                testID={`suggestion-place-${index}`}>
                <ThemedText numberOfLines={1}>📍 {place.label}</ThemedText>
                {place.context != null && (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {formatPlaceContext(place.context)}
                  </ThemedText>
                )}
              </Pressable>
            ))}
            {trails.length > 0 && (
              <SectionTitle label={t('search.sectionTrails')} />
            )}
            {trails.map((trail) => (
              <Pressable
                key={trail.id}
                onPress={() => onSelectTrail(trail)}
                style={styles.row}
                accessibilityRole="button"
                testID={`suggestion-trail-${trail.slug}`}>
                <ThemedText numberOfLines={1}>🥾 {trail.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatDistanceM(trail.lengthM)}
                </ThemedText>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function SectionTitle({ label }: { label: string }) {
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.sectionTitle}>
      {label.toUpperCase()}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 4,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.15)',
    maxHeight: 320,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  scroll: {
    flexGrow: 0,
  },
  stateRow: {
    alignItems: 'center',
    padding: Spacing.three,
  },
  sectionTitle: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: 2,
    letterSpacing: 1,
  },
  row: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: 1,
  },
});
