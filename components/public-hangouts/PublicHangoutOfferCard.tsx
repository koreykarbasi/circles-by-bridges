import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { MemberOffer } from "@/lib/public-hangouts-api";
import type { ThemeColors } from "@/constants/colors";
import { HangoutButton } from "./PublicHangoutControls";
import type { PublicHangoutStyles } from "./styles";

export type FeedbackDraft = {
  eventRating: 1 | 2 | 3;
  venueRating?: 1 | 2 | 3;
  attendAgain: boolean;
  comment: string;
  badIncident: string;
  participantRatings: Record<string, 1 | 2 | 3>;
};

type Props = {
  offer: MemberOffer;
  colors: ThemeColors;
  styles: PublicHangoutStyles;
  saving: boolean;
  feedback: FeedbackDraft;
  participants: { userId: string; displayName: string }[];
  reportMessage: string;
  hasReportedParticipant: boolean;
  onRespond: (offer: MemberOffer, action: "accept" | "decline" | "cancel") => void;
  onFeedbackChange: (patch: Partial<FeedbackDraft>) => void;
  onLoadParticipants: () => void;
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
  participants,
  reportMessage,
  hasReportedParticipant,
  onRespond,
  onFeedbackChange,
  onLoadParticipants,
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
        {offer.status === "pending" && typeof offer.spotsRemaining === "number" ? (
          <Text style={styles.tentative}>
            {offer.spotsRemaining === 1 ? "Only 1 spot left" : `${offer.spotsRemaining} spots left`}
          </Text>
        ) : null}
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

      {offer.status === "waitlisted" ? (
        <View style={styles.notice}>
          <Text style={styles.body}>
            This event is currently full{offer.waitlistPosition ? ` — you are #${offer.waitlistPosition} on the waitlist` : " — you are on the waitlist"}. If a spot opens, we will send you an invitation.
          </Text>
        </View>
      ) : null}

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
          <View style={styles.field}>
            <Text style={styles.label}>Did you enjoy the event? (1–3 stars)</Text>
            <View style={styles.chips}>
              {([1, 2, 3] as const).map(star => (
                <StarChoice
                  key={star}
                  label={`${star} ${star === 1 ? "Star" : "Stars"}`}
                  selected={feedback.eventRating === star}
                  onPress={() => onFeedbackChange({ eventRating: star })}
                  styles={styles}
                />
              ))}
            </View>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>How was the venue? (1–3 stars)</Text>
            <View style={styles.chips}>
              {([1, 2, 3] as const).map(star => (
                <StarChoice
                  key={star}
                  label={`${star} ${star === 1 ? "Star" : "Stars"}`}
                  selected={feedback.venueRating === star}
                  onPress={() => onFeedbackChange({ venueRating: feedback.venueRating === star ? undefined : star })}
                  styles={styles}
                />
              ))}
            </View>
          </View>
          <FeedbackToggle
            label="I would attend another hangout"
            selected={feedback.attendAgain}
            onPress={() => onFeedbackChange({ attendAgain: !feedback.attendAgain })}
            styles={styles}
          />
          <View style={styles.field}>
            <Text style={styles.label}>
              {feedback.eventRating <= 2 ? "Please tell us how we can make this better" : "A note (optional)"}
            </Text>
            <TextInput
              accessibilityLabel="Feedback note"
              value={feedback.comment}
              onChangeText={comment => onFeedbackChange({ comment })}
              style={styles.input}
            />
          </View>
          {feedback.eventRating === 1 ? (
            <View style={styles.field}>
              <Text style={styles.label}>Did something bad happen? (private)</Text>
              <TextInput
                accessibilityLabel="Did something bad happen"
                value={feedback.badIncident}
                onChangeText={badIncident => onFeedbackChange({ badIncident })}
                placeholder="Tell us privately so our team can review"
                style={styles.input}
              />
            </View>
          ) : null}
          {event.revealed ? (
            <View style={styles.field}>
              <Text style={styles.label}>Rate compatibility with participants (private, 1–3 stars)</Text>
              {participants.length ? participants.map(person => (
                <View key={person.userId} style={styles.field}>
                  <Text style={styles.muted}>{person.displayName}</Text>
                  <View style={styles.chips}>
                    {([1, 2, 3] as const).map(star => (
                      <StarChoice
                        key={star}
                        label={`${star} ${star === 1 ? "Star" : "Stars"}`}
                        selected={feedback.participantRatings[person.userId] === star}
                        onPress={() => onFeedbackChange({
                          participantRatings: {
                            ...feedback.participantRatings,
                            [person.userId]: star,
                          },
                        })}
                        styles={styles}
                      />
                    ))}
                  </View>
                </View>
              )) : (
                <HangoutButton
                  label="Load participants to rate compatibility"
                  onPress={onLoadParticipants}
                  colors={colors}
                  secondary
                />
              )}
            </View>
          ) : null}
          <HangoutButton
            label={offer.submittedFeedback ? "Update feedback" : "Send feedback"}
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

function StarChoice({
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
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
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
