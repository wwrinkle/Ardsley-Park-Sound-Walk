// The landing page's video of a walk through the park (2½ minutes, the app's music mixed with the walk's own sound).
// A plain <video> from public/video/, found relative to the page like the rest of public/ (the site is served from a
// subfolder). preload="none" with a poster: nothing but the poster image downloads until the visitor presses play,
// which keeps the page light on mobile data; then the browser streams it (the file is encoded with faststart).
import { useEffect, useRef } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { YOUTUBE_URL } from './demoVideoLinks';

export function DemoVideo({ stopped, captionColor }: { stopped: boolean; captionColor: string }) {
  const video = useRef<HTMLVideoElement>(null);
  // Start opens the walker: the video stops there, before the walk's audio starts, and if it is unmounted.
  useEffect(() => {
    const el = video.current;
    if (stopped) el?.pause();
    return () => el?.pause();
  }, [stopped]);
  return (
    <View style={styles.frame}>
      <video
        ref={video}
        src="video/walk-demo.mp4"
        poster="video/walk-demo-poster.jpg"
        preload="none"
        controls
        playsInline
        style={{ width: '100%', aspectRatio: '9 / 16', borderRadius: 12, backgroundColor: '#000', display: 'block' }}
      />
      <Text style={[styles.caption, { color: captionColor }]}>
        A walk through the park, with sound (2½ min).{' '}
        <Text style={styles.link} onPress={() => void Linking.openURL(YOUTUBE_URL)} accessibilityRole="link">
          Watch on YouTube
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 300, alignSelf: 'center', gap: 6 },
  caption: { fontSize: 14, textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
