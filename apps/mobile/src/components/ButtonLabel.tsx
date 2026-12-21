import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

type ButtonLabelProps = {
  children: string;
  style?: StyleProp<TextStyle>;
};

/** Keeps CTA labels on one centered line so words cannot split across the button. */
export function ButtonLabel({ children, style }: ButtonLabelProps) {
  return (
    <Text numberOfLines={1} style={[styles.label, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    textAlign: 'center',
    flexShrink: 0,
  },
});
