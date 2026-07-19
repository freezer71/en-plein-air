import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600;

export function AnimatedSplashOverlay() {
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);
  const reduceMotion = useReducedMotion();

  if (!visible) return null;

  // Animations réduites : simple fondu, sans easing élastique.
  const splashKeyframe = reduceMotion
    ? new Keyframe({
        0: { opacity: 1 },
        100: { opacity: 0 },
      })
    : new Keyframe({
        0: {
          transform: [{ scale: 1 }],
          opacity: 1,
        },
        20: {
          opacity: 1,
        },
        70: {
          opacity: 0,
          easing: Easing.elastic(0.7),
        },
        100: {
          opacity: 0,
          transform: [{ scale: 1 }],
          easing: Easing.elastic(0.7),
        },
      });

  const image = <Image style={styles.image} source={require('@/assets/images/logo.png')} />;

  return animate ? (
    <Animated.View
      entering={splashKeyframe.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={styles.splashOverlay}>
      {image}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={styles.splashOverlay}>
      {image}
    </View>
  );
}

const keyframe = new Keyframe({
  0: {
    transform: [{ scale: INITIAL_SCALE_FACTOR }],
  },
  100: {
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const logoKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
  },
  40: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
    easing: Easing.elastic(0.7),
  },
  100: {
    opacity: 1,
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const glowKeyframe = new Keyframe({
  0: {
    transform: [{ rotateZ: '0deg' }],
  },
  100: {
    transform: [{ rotateZ: '7200deg' }],
  },
});

export function AnimatedIcon() {
  const reduceMotion = useReducedMotion();

  // Animations réduites : pas de halo rotatif ni de rebond élastique — un simple
  // fondu, la lueur restant fixe en repère visuel.
  return (
    <View style={styles.iconContainer}>
      <Animated.View
        entering={reduceMotion ? FadeIn.duration(DURATION) : glowKeyframe.duration(60 * 1000 * 4)}
        style={styles.glow}>
        <Image style={styles.glow} source={require('@/assets/images/logo-glow.png')} />
      </Animated.View>

      <Animated.View
        entering={reduceMotion ? FadeIn.duration(DURATION) : keyframe.duration(DURATION)}
        style={styles.background}
      />
      <Animated.View
        style={styles.imageContainer}
        entering={reduceMotion ? FadeIn.duration(DURATION) : logoKeyframe.duration(DURATION)}>
        <Image style={styles.image} source={require('@/assets/images/logo.png')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  imageContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  glow: {
    width: 201,
    height: 201,
    position: 'absolute',
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 128,
    height: 128,
    zIndex: 100,
  },
  image: {
    width: 120,
    height: 120,
  },
  background: {
    borderRadius: 40,
    // fixe : calé sur le splash clair de la marque (dégradé papier crème).
    experimental_backgroundImage: `linear-gradient(180deg, #fffdf6, #f6f3ea)`,
    width: 128,
    height: 128,
    position: 'absolute',
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    // fixe : calé sur le splash clair — papier crème, doit rester aligné avec
    // backgroundColor du plugin expo-splash-screen (app.config.ts) pour une
    // transition invisible.
    backgroundColor: '#f6f3ea',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
