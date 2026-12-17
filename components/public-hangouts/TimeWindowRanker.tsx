import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  DEFAULT_TIME_WINDOW_RANKING,
  WEEK_SECTIONS,
  WINDOWS,
  flattenTimeWindowRanking,
  hydrateTimeWindowRanking,
  type TimeWindow,
  type TimeWindowRanking,
  type WeekSectionId,
} from "@shared/public-hangouts";
import type { ThemeColors } from "@/constants/colors";
import DraggableRankList, { type RankOption } from "./DraggableRankList";

type Props = {
  timeSlots: string[];
  onChange: (nextTimeSlots: string[]) => void;
  colors: ThemeColors;
  onDragStateChange?: (dragging: boolean) => void;
};

const SECTION_OPTIONS: RankOption[] = WEEK_SECTIONS.map((section) => ({
  id: section.id,
  label: section.name,
  detail: section.detail,
}));

const WINDOW_OPTIONS: RankOption[] = WINDOWS.map((w) => ({
  id: w.id,
  label: w.name,
  detail: w.detail,
}));

export default function TimeWindowRanker({
  timeSlots,
  onChange,
  colors,
  onDragStateChange,
}: Props) {
  const styles = useMemo(() => createStyles(colors), [colors]);

  const ranking: TimeWindowRanking = useMemo(
    () => hydrateTimeWindowRanking(timeSlots),
    [timeSlots],
  );

  const commit = (next: TimeWindowRanking) => {
    onChange(flattenTimeWindowRanking(next));
  };

  const handleSectionOrderChange = (nextSectionOrder: string[]) => {
    const typedOrder = nextSectionOrder as WeekSectionId[];
    const nextWindows: Record<WeekSectionId, TimeWindow[]> = {
      ...ranking.windowOrderBySection,
    };

    // If a previously excluded section is re-included, restore its default times of day
    for (const sectionId of typedOrder) {
      if (!nextWindows[sectionId] || nextWindows[sectionId].length === 0) {
        nextWindows[sectionId] = [...DEFAULT_TIME_WINDOW_RANKING.windowOrderBySection[sectionId]];
      }
    }

    commit({
      sectionOrder: typedOrder,
      windowOrderBySection: nextWindows,
    });
  };

  const handleWindowOrderChange = (sectionId: WeekSectionId, nextWindows: string[]) => {
    const typedWindows = nextWindows as TimeWindow[];
    const nextMap: Record<WeekSectionId, TimeWindow[]> = {
      ...ranking.windowOrderBySection,
      [sectionId]: typedWindows,
    };

    // If all 3 times of day are excluded for a section, exclude the section itself
    const nextSectionOrder =
      typedWindows.length === 0
        ? ranking.sectionOrder.filter((id) => id !== sectionId)
        : ranking.sectionOrder;

    commit({
      sectionOrder: nextSectionOrder,
      windowOrderBySection: nextMap,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.stepHeader}>
        <Text style={styles.stepBadge}>STEP 1</Text>
        <Text style={styles.stepTitle}>Rank the parts of the week</Text>
      </View>

      <DraggableRankList
        options={SECTION_OPTIONS}
        selected={ranking.sectionOrder}
        onChange={handleSectionOrderChange}
        colors={colors}
        onDragStateChange={onDragStateChange}
        emptyLabel="No days selected yet. Tap a part of the week below to include it."
        excludedLabel="Unavailable parts of the week — tap to include"
      />

      {ranking.sectionOrder.length > 0 ? (
        <View style={styles.subRankContainer}>
          <View style={styles.stepHeader}>
            <Text style={styles.stepBadge}>STEP 2</Text>
            <Text style={styles.stepTitle}>Rank best times of day for each</Text>
          </View>

          {ranking.sectionOrder.map((sectionId, idx) => {
            const section = WEEK_SECTIONS.find((s) => s.id === sectionId);
            if (!section) return null;
            const selectedWindows = ranking.windowOrderBySection[sectionId] || [];

            return (
              <View key={sectionId} style={styles.sectionBox}>
                <View style={styles.sectionBoxHeader}>
                  <Text style={styles.sectionBoxRank}>#{idx + 1}</Text>
                  <Text style={styles.sectionBoxTitle}>{section.name}</Text>
                  <Text style={styles.sectionBoxDetail}>{section.detail}</Text>
                </View>

                <DraggableRankList
                  options={WINDOW_OPTIONS}
                  selected={selectedWindows}
                  onChange={(next) => handleWindowOrderChange(sectionId, next)}
                  colors={colors}
                  onDragStateChange={onDragStateChange}
                  compact
                  showHint={false}
                  excludedLabel="Excluded times — tap to include"
                />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      gap: 12,
    },
    stepHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    stepBadge: {
      fontSize: 10,
      fontFamily: "Nunito_700Bold",
      color: colors.primary,
      backgroundColor: colors.primaryMuted,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      overflow: "hidden",
      letterSpacing: 0.6,
    },
    stepTitle: {
      fontSize: 13,
      fontFamily: "Nunito_700Bold",
      color: colors.text,
    },
    subRankContainer: {
      gap: 10,
      paddingTop: 6,
    },
    sectionBox: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 12,
      gap: 8,
    },
    sectionBoxHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    sectionBoxRank: {
      fontSize: 12,
      fontFamily: "Nunito_700Bold",
      color: colors.primary,
    },
    sectionBoxTitle: {
      fontSize: 13.5,
      fontFamily: "Nunito_700Bold",
      color: colors.text,
    },
    sectionBoxDetail: {
      fontSize: 12,
      fontFamily: "Nunito_400Regular",
      color: colors.textTertiary,
      marginLeft: "auto",
    },
  });
