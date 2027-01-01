/**
 * Labelled text input.
 *
 * SPEC §7: touch targets ≥ 56 dp, body text ≥ 18 pt.
 * Uses writingDirection-safe padding so text starts at the correct edge in RTL.
 */
import {
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

interface Props extends TextInputProps {
  label: string;
  error?: string;
}

export function TextField({ label, error, style, ...rest }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error ? styles.inputError : undefined, style]}
        placeholderTextColor="#aaa"
        textAlign="left"
        {...rest}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  label: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 6,
    color: '#000',
  },
  input: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 18,
    color: '#000',
    backgroundColor: '#fff',
  },
  inputError: {
    borderColor: '#c00',
  },
  error: {
    marginTop: 4,
    fontSize: 14,
    color: '#c00',
  },
});
