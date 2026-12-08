// The landing screen's link to the video of a walk through the park. On web it plays in the page (DemoVideo.web.tsx);
// the apps open it on YouTube (in the YouTube app where it's installed) rather than play it themselves: a video player
// in the app would take over the audio session that the walk's audio engine runs on, and it would add a native module.
import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { YOUTUBE_URL } from './demoVideoLinks';

export function DemoVideo({ captionColor }: { stopped: boolean; captionColor: string }) {
  return (
    <Pressable onPress={() => void Linking.openURL(YOUTUBE_URL)} accessibilityRole="link" hitSlop={8}>
      <Text style={[styles.link, { color: captionColor }]}>▶ Watch a walk through the park (2½ min)</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 16, textDecorationLine: 'underline' },
});
