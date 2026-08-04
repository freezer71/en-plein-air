import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * Alias des liens universels du site : une URL web /sentiers/<slug> (pluriel)
 * ouverte dans l'app redirige vers l'écran natif /sentier/<slug> (singulier).
 */
export default function SentierDepuisLienWeb() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <Redirect href={{ pathname: '/sentier/[slug]', params: { slug } }} />;
}
