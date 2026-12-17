import React, { useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ThemeColors } from "@/constants/colors";

export type RankOption = {
  id: string;
  label: string;
  detail?: string;
};

type Props = {
  options: RankOption[];
  selected: string[];
  onChange: (nextSelected: string[]) => void;
  colors: ThemeColors;
  onDragStateChange?: (dragging: boolean) => void;
  compact?: boolean;
  emptyLabel?: string;
  excludedLabel?: string;
  showHint?: boolean;
};

const ROW_GAP = 8;
const COMPACT_GAP = 6;

function rankGradient(index: number, total: number, primary: string) {
  const pct = total <= 1 ? 1 : Math.max(0, 1 - index / (total - 1));
  const r = Math.round(155 * pct + 72 * (1 - pct));
  const g = Math.round(125 * pct + 58 * (1 - pct));
  const b = Math.round(255 * pct + 112 * (1 - pct));
  return {
    badgeBg: `rgba(${r},${g},${b},0.22)`,
    badgeText: index === 0 ? primary : `rgb(${r},${g},${b})`,
    borderColor: `rgba(${r},${g},${b},${0.28 + pct * 0.3})`,
  };
}

export default function DraggableRankList({
  options,
  selected,
  onChange,
  colors,
  onDragStateChange,
  compact = false,
  emptyLabel = "No choices included yet. Tap one below to include it.",
  excludedLabel = "Excluded — tap to include",
  showHint = true,
}: Props) {
  const styles = useMemo(() => createStyles(colors, compact), [colors, compact]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetY = useRef(new Animated.Value(0)).current;
  const heightsRef = useRef<Record<string, number>>({});
  const gap = compact ? COMPACT_GAP : ROW_GAP;

  const liveRef = useRef({
    selected,
    onChange,
    onDragStateChange,
    draggingId: null as string | null,
    cumulativeShift: 0,
  });
  liveRef.current.selected = selected;
  liveRef.current.onChange = onChange;
  liveRef.current.onDragStateChange = onDragStateChange;

  const optionById = useMemo(() => {
    const map = new Map<string, RankOption>();
    for (const option of options) map.set(option.id, option);
    return map;
  }, [options]);

  const includedOptions = useMemo(
    () =>
      selected
        .map((id) => optionById.get(id))
        .filter((option): option is RankOption => Boolean(option)),
    [selected, optionById],
  );

  const excludedOptions = useMemo(
    () => options.filter((option) => !selected.includes(option.id)),
    [options, selected],
  );

  const respondersRef = useRef<Record<string, ReturnType<typeof PanResponder.create>>>({});

  const finishDrag = () => {
    liveRef.current.draggingId = null;
    liveRef.current.cumulativeShift = 0;
    dragOffsetY.setValue(0);
    setDraggingId(null);
    liveRef.current.onDragStateChange?.(false);
  };

  const getResponder = (id: string) => {
    if (respondersRef.current[id]) return respondersRef.current[id];

    respondersRef.current[id] = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        liveRef.current.draggingId = id;
        liveRef.current.cumulativeShift = 0;
        dragOffsetY.setValue(0);
        setDraggingId(id);
        liveRef.current.onDragStateChange?.(true);
        if (Platform.OS !== "web") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      },
      onPanResponderMove: (_, gesture) => {
        if (liveRef.current.draggingId !== id) return;

        const currentOrder = liveRef.current.selected;
        let currentIndex = currentOrder.indexOf(id);
        if (currentIndex < 0) return;

        let adjustedDy = gesture.dy - liveRef.current.cumulativeShift;
        const defaultHeight = compact ? 44 : 58;

        // Swap downward when dragged past midpoint of next item
        while (currentIndex < currentOrder.length - 1) {
          const nextId = currentOrder[currentIndex + 1];
          const nextHeight = (heightsRef.current[nextId] || defaultHeight) + gap;
          if (adjustedDy > nextHeight * 0.5) {
            const reordered = [...liveRef.current.selected];
            [reordered[currentIndex], reordered[currentIndex + 1]] = [
              reordered[currentIndex + 1],
              reordered[currentIndex],
            ];
            liveRef.current.selected = reordered;
            liveRef.current.cumulativeShift += nextHeight;
            adjustedDy = gesture.dy - liveRef.current.cumulativeShift;
            currentIndex += 1;
            liveRef.current.onChange(reordered);
            if (Platform.OS !== "web") {
              void Haptics.selectionAsync();
            }
          } else {
            break;
          }
        }

        // Swap upward when dragged past midpoint of previous item
        while (currentIndex > 0) {
          const prevId = currentOrder[currentIndex - 1];
          const prevHeight = (heightsRef.current[prevId] || defaultHeight) + gap;
          if (adjustedDy < -prevHeight * 0.5) {
            const reordered = [...liveRef.current.selected];
            [reordered[currentIndex], reordered[currentIndex - 1]] = [
              reordered[currentIndex - 1],
              reordered[currentIndex],
            ];
            liveRef.current.selected = reordered;
            liveRef.current.cumulativeShift -= prevHeight;
            adjustedDy = gesture.dy - liveRef.current.cumulativeShift;
            currentIndex -= 1;
            liveRef.current.onChange(reordered);
            if (Platform.OS !== "web") {
              void Haptics.selectionAsync();
            }
          } else {
            break;
          }
        }

        dragOffsetY.setValue(adjustedDy);
      },
      onPanResponderRelease: finishDrag,
      onPanResponderTerminate: finishDrag,
    });

    return respondersRef.current[id];
  };

  const handleExclude = (id: string) => {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync();
    }
    onChange(selected.filter((value) => value !== id));
  };

  const handleInclude = (id: string) => {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync();
    }
    if (selected.includes(id)) return;
    onChange([...selected, id]);
  };

  return (
    <View style={styles.wrapper}>
      {includedOptions.length > 0 ? (
        <View style={styles.list}>
          {includedOptions.map((option, index) => {
            const isDragging = draggingId === option.id;
            const gradient = rankGradient(index, includedOptions.length, colors.primary);
            const responder = getResponder(option.id);

            return (
              <Animated.View
                key={option.id}
                onLayout={(event) => {
                  heightsRef.current[option.id] = event.nativeEvent.layout.height;
                }}
                style={[
                  styles.card,
                  { borderColor: isDragging ? colors.primary : gradient.borderColor },
                  isDragging && styles.cardDragging,
                  isDragging && { transform: [{ translateY: dragOffsetY }, { scale: 1.02 }] },
                ]}
              >
                <View
                  {...responder.panHandlers}
                  style={[
                    styles.dragArea,
                    Platform.OS === "web"
                      ? ({ cursor: isDragging ? "grabbing" : "grab", userSelect: "none" } as any)
                      : null,
                  ]}
                  accessibilityLabel={`Drag to reorder ${option.label}, ranked ${index + 1}`}
                >
                  <Ionicons
                    name="reorder-three-outline"
                    size={compact ? 18 : 20}
                    color={isDragging ? colors.primary : colors.textTertiary}
                    style={styles.gripIcon}
                  />
                  <View
                    style={[
                      styles.rankBadge,
                      {
                        backgroundColor: gradient.badgeBg,
                        borderColor: gradient.borderColor,
                      },
                    ]}
                  >
                    <Text style={[styles.rankNum, { color: gradient.badgeText }]}>
                      {index + 1}
                    </Text>
                  </View>
                  <View style={styles.copy}>
                    <Text style={styles.cardLabel} numberOfLines={1}>
                      {option.label}
                    </Text>
                    {option.detail ? (
                      <Text style={styles.cardDetail} numberOfLines={1}>
                        {option.detail}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Exclude ${option.label}`}
                  hitSlop={6}
                  onPress={() => handleExclude(option.id)}
                  style={({ pressed }) => [
                    styles.excludeBtn,
                    pressed && styles.excludeBtnPressed,
                  ]}
                >
                  <Ionicons name="close" size={compact ? 14 : 16} color={colors.textTertiary} />
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>{emptyLabel}</Text>
        </View>
      )}

      {showHint && includedOptions.length > 1 ? (
        <View style={styles.hintRow}>
          <Ionicons name="swap-vertical-outline" size={12} color={colors.textTertiary} />
          <Text style={styles.hintText}>Drag to reorder · Tap × to exclude</Text>
        </View>
      ) : null}

      {excludedOptions.length > 0 ? (
        <View style={styles.excludedWrap}>
          <Text style={styles.excludedTitle}>{excludedLabel}</Text>
          <View style={styles.excludedChips}>
            {excludedOptions.map((option) => (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`Include ${option.label}`}
                onPress={() => handleInclude(option.id)}
                style={({ pressed }) => [
                  styles.includeChip,
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Ionicons name="add" size={14} color={colors.primary} />
                <Text style={styles.includeChipText}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors, compact: boolean) =>
  StyleSheet.create({
    wrapper: {
      gap: compact ? 6 : 8,
    },
    list: {
      gap: compact ? COMPACT_GAP : ROW_GAP,
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.background,
      borderRadius: compact ? 11 : 13,
      borderWidth: 1.5,
      paddingRight: compact ? 8 : 10,
      zIndex: 1,
    },
    cardDragging: {
      zIndex: 100,
      elevation: 8,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.35,
      shadowRadius: 12,
      backgroundColor: colors.surfaceElevated,
    },
    dragArea: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: compact ? 8 : 10,
      paddingVertical: compact ? 8 : 11,
      paddingLeft: compact ? 8 : 10,
      paddingRight: 6,
    },
    gripIcon: {
      marginRight: -2,
    },
    rankBadge: {
      width: compact ? 24 : 28,
      height: compact ? 24 : 28,
      borderRadius: compact ? 7 : 9,
      borderWidth: 1.25,
      alignItems: "center",
      justifyContent: "center",
    },
    rankNum: {
      fontSize: compact ? 12 : 13,
      fontFamily: "Nunito_700Bold",
    },
    copy: {
      flex: 1,
      minWidth: 0,
      gap: 1,
    },
    cardLabel: {
      color: colors.text,
      fontSize: compact ? 13 : 14,
      fontFamily: "Nunito_700Bold",
    },
    cardDetail: {
      color: colors.textTertiary,
      fontSize: 11.5,
      fontFamily: "Nunito_400Regular",
    },
    excludeBtn: {
      width: compact ? 28 : 32,
      height: compact ? 28 : 32,
      borderRadius: 8,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    excludeBtnPressed: {
      opacity: 0.7,
    },
    emptyBox: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: 10,
      padding: 12,
    },
    emptyText: {
      color: colors.textTertiary,
      fontSize: 12,
      fontFamily: "Nunito_400Regular",
    },
    hintRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingTop: 2,
    },
    hintText: {
      color: colors.textTertiary,
      fontSize: 11,
      fontFamily: "Nunito_600SemiBold",
    },
    excludedWrap: {
      gap: 6,
      paddingTop: 4,
    },
    excludedTitle: {
      color: colors.textSecondary,
      fontSize: 12,
      fontFamily: "Nunito_600SemiBold",
    },
    excludedChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    includeChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: compact ? 5 : 7,
      paddingHorizontal: compact ? 9 : 11,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
    },
    includeChipText: {
      color: colors.primary,
      fontSize: 12,
      fontFamily: "Nunito_700Bold",
    },
  });
