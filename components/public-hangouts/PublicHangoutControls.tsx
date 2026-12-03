import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import type { ThemeColors } from "@/constants/colors";
import type { PublicHangoutStyles } from "./styles";

export function HangoutButton({
  label,
  onPress,
  colors,
  secondary = false,
  danger = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: danger ? colors.accentSoft : secondary ? colors.surfaceElevated : colors.primary },
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[
        styles.buttonText,
        { color: danger ? colors.danger : secondary ? colors.primary : colors.onPrimary },
      ]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SmallButton({
  label,
  onPress,
  colors,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.smallButton,
        { borderColor: colors.border },
        disabled && styles.disabled,
      ]}
    >
      <Text style={{ color: colors.text, fontFamily: "Nunito_700Bold" }}>{label}</Text>
    </Pressable>
  );
}

export function PreferenceChoice({
  label,
  selected,
  onPress,
  styles: themeStyles,
  role = "checkbox",
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: PublicHangoutStyles;
  role?: "checkbox" | "radio";
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === "checkbox" ? { checked: selected } : { selected }}
      onPress={onPress}
      style={[themeStyles.choice, selected && themeStyles.choiceSelected]}
    >
      <Text style={[themeStyles.choiceText, selected && themeStyles.choiceTextSelected]}>
        {label}
      </Text>
      {role === "checkbox" ? (
        <Text style={themeStyles.choiceState}>{selected ? "Included" : "Excluded"}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 11,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  buttonText: { fontSize: 14, fontFamily: "Nunito_700Bold" },
  smallButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 38,
    justifyContent: "center",
  },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.78 },
});
