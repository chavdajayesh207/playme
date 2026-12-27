import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients } from '../theme/colors';

interface AvatarProps {
  name: string;
  uri?: string;
  size?: number;
  online?: boolean;
  borderRadius?: number;
}

export const Avatar: React.FC<AvatarProps> = ({ name, uri, size = 44, online, borderRadius }) => {
  const [failed, setFailed] = useState(false);
  const r = borderRadius ?? Math.round(size * 0.34);
  const initial = (name || '?').trim()[0]?.toUpperCase() || '?';

  return (
    <View style={{ width: size, height: size }}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: r, backgroundColor: colors.bgCard }}
          onError={() => setFailed(true)}
        />
      ) : (
        <LinearGradient
          colors={[...gradients.neon]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.fallback, { width: size, height: size, borderRadius: r }]}
        >
          <Text style={[styles.initial, { fontSize: Math.round(size * 0.4) }]}>{initial}</Text>
        </LinearGradient>
      )}
      {online && (
        <View
          style={[
            styles.dot,
            {
              width: Math.max(10, Math.round(size * 0.28)),
              height: Math.max(10, Math.round(size * 0.28)),
              borderRadius: 99,
            },
          ]}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    color: '#fff',
    fontWeight: '700',
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    backgroundColor: colors.emerald,
    borderWidth: 2,
    borderColor: colors.bgElevated,
  },
});
