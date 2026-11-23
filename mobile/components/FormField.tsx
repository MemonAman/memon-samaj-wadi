/**
 * mobile/components/FormField.tsx
 * Reusable labeled TextInput with hint and validation error display.
 */

import React from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from "react-native";
import { Colors, Radius, Spacing } from "../constants/theme";

interface FormFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  prefix?: string;
}

export function FormField({
  label,
  hint,
  error,
  prefix,
  style,
  ...inputProps
}: FormFieldProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          Boolean(error) && styles.inputRowError,
          inputProps.editable === false && styles.inputRowDisabled,
        ]}
      >
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={Colors.textMuted}
          style={[styles.input, style]}
          {...inputProps}
        />
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hintText}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.md,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.text,
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  inputRowError: {
    borderColor: Colors.danger,
  },
  inputRowDisabled: {
    backgroundColor: Colors.surfaceMuted,
  },
  prefix: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.primary,
    marginRight: 8,
    paddingRight: 8,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: Colors.text,
    paddingVertical: 12,
  },
  hintText: {
    marginTop: 5,
    fontSize: 12,
    color: Colors.textMuted,
  },
  errorText: {
    marginTop: 5,
    fontSize: 12,
    color: Colors.danger,
    fontWeight: "500",
  },
});

