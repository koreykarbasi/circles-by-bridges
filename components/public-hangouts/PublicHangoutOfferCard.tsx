import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { MemberOffer } from "@/lib/public-hangouts-api";
import type { ThemeColors } from "@/constants/colors";
import { HangoutButton } from "./PublicHangoutControls";
import type { PublicHangoutStyles } from "./styles";

export type FeedbackDraft = {
  enjoyed: boolean;
  attendAgain: boolean;
  comment: string;
};

type Props = {
  offer: MemberOffer;
  colors: ThemeColors;
  styles: PublicHangoutStyles;
  saving: boolean;
  feedback: FeedbackDraft;
  reportMessage: string;
  hasReportedParticipant: boolean;
  onRespond: (offer: MemberOffer, action: "accept" | "decline" | "cancel") => void;
  onFeedbackChange: (patch: Partial<FeedbackDraft>) => void;
  onFeedbackSubmit: (offer: MemberOffer) => void;
  onReportChange: (message: string) => void;
  onReportSubmit: (eventId: string) => void;
  onChooseParticipant: (eventId: string, blockParticipant: boolean) => void;
  onCalendar: (calendarPath: string) => void;
};

function eventDate(value: string) {
  if (!value) return "Date to be confirmed";
  return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: "America/Toronto",
  });
}

function pretty(value: string) {
  return value.replace(/-/g, " ").replace(/\b\w/g, character => character.toUpperCase());
}

export default function PublicHangoutOfferCard({
  offer,
  colors,
  styles,
  saving,
  feedback,
  reportMessage,
  hasReportedParticipant,
  onRespond,
  onFeedbackChange,
  onFeedbackSubmit,
  onReportChange,
  onReportSubmit,
  onChooseParticipant,
  onCalendar,
}: Props) {
  const event = offer.event;

  return (
    <View style={styles.card}>
      <View style={styles.badgeRow}>
        <Text style={styles.badge}>{pretty(offer.status)}</Text>
        {offer.status === "accepted" && event.status === "offering" ? (
          <Text style={styles.tentative}>Tentative · awaiting 5</Text>
        ) : null}
      </View>
      <Text style={styles.cardTitle}>{event.activityName || event.title}</Text>
      <Text style={styles.body}>
        {eventDate(event.date)} · {event.timeWindowLabel || pretty(event.window)} · {event.region}
      </Text>
      <Text style={styles.muted}>
        Age-compatible group · up to {event.capacity} people · expected spend ${event.expectedSpend}
      </Text>
      {offer.deadline ? <Text style={styles.muted}>Reply by {eventDate(offer.deadline)}</Text> : null}

      {offer.status === "pending" ? (
        <View style={styles.actions}>
          <HangoutButton
            label="Accept invitation"
            onPress={() => onRespond(offer, "accept")}
            colors={colors}
            disabled={saving}
          />
          <HangoutButton
            label="Decline"
            onPress={() => onRespond(offer, "decline")}
            colors={colors}
            secondary
            disabled={saving}
          />
        </View>
      ) : null}

      {offer.status === "accepted" && !event.revealed ? (
        <View style={styles.notice}>
          <Text style={styles.body}>Exact venue and time appear only after reveal. No location is shared yet.</Text>
          <HangoutButton
            label="Cancel my place"
            onPress={() => onRespond(offer, "cancel")}
            colors={colors}
            secondary
            disabled={saving}
          />
        </View>
      ) : null}

      {offer.status === "accepted" && event.revealed ? (
        <View style={styles.notice}>
          <Text style={styles.cardTitle}>{event.venueName}</Text>
          <Text style={styles.body}>{event.address}</Text>
          <Text style={styles.body}>
            {event.startAt ? new Date(event.startAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}
            {" – "}
            {event.endAt ? new Date(event.endAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}
          </Text>
          {event.calendarPath ? (
            <HangoutButton
              label="Add to calendar"
              onPress={() => onCalendar(event.calendarPath!)}
              colors={colors}
              secondary
            />
          ) : null}
          <HangoutButton
            label="View participants / block"
            onPress={() => onChooseParticipant(offer.eventId, true)}
            colors={colors}
            secondary
          />
          <HangoutButton
            label="Cancel my place"
            onPress={() => onRespond(offer, "cancel")}
            colors={colors}
            secondary
            disabled={saving}
          />
        </View>
      ) : null}

      {offer.canFeedback ? (
        <View style={styles.subCard}>
          <Text style={styles.label}>After the hangout</Text>
          <FeedbackToggle
            label="I enjoyed this"
            selected={feedback.enjoyed}
            onPress={() => onFeedbackChange({ enjoyed: !feedback.enjoyed })}
            styles={styles}
          />
          <FeedbackToggle
            label="I would attend again"
            selected={feedback.attendAgain}
            onPress={() => onFeedbackChange({ attendAgain: !feedback.attendAgain })}
            styles={styles}
          />
          <View style={styles.field}>
            <Text style={styles.label}>A note (optional)</Text>
            <TextInput
              accessibilityLabel="A note (optional)"
              value={feedback.comment}
              onChangeText={comment => onFeedbackChange({ comment })}
              style={styles.input}
            />
          </View>
          <HangoutButton
            label="Send feedback"
            onPress={() => onFeedbackSubmit(offer)}
            colors={colors}
            disabled={saving}
          />
        </View>
      ) : null}

      {offer.status === "accepted" ? (
        <View style={styles.subCard}>
          <Text style={styles.label}>Safety concern</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Report message</Text>
            <TextInput
              accessibilityLabel="Report message"
              value={reportMessage}
              onChangeText={onReportChange}
              placeholder="Describe what happened"
              style={styles.input}
            />
          </View>
          {event.revealed ? (
            <HangoutButton
              label="Choose a participant (optional)"
              onPress={() => onChooseParticipant(offer.eventId, false)}
              colors={colors}
              secondary
            />
          ) : null}
          {hasReportedParticipant ? (
            <Text style={styles.muted}>A revealed participant is selected for this report.</Text>
          ) : null}
          <HangoutButton
            label="Send private report"
            onPress={() => onReportSubmit(offer.eventId)}
            colors={colors}
            disabled={saving}
          />
        </View>
      ) : null}
    </View>
  );
}

function FeedbackToggle({
  label,
  selected,
  onPress,
  styles,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: PublicHangoutStyles;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
      <Text style={styles.choiceState}>{selected ? "Selected" : "Not selected"}</Text>
    </Pressable>
  );
}
