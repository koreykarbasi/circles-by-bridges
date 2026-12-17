import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  CATEGORIES,
  DEFAULT_TIME_WINDOW_RANKING,
  REGIONS,
  flattenTimeWindowRanking,
} from "@shared/public-hangouts";
import type {
  MemberDashboard,
  MemberOffer,
  PublicCatalog,
  PublicProfile,
} from "@/lib/public-hangouts-api";
import { publicHangoutsBase, v3Request } from "@/lib/public-hangouts-api";
import type { ThemeColors } from "@/constants/colors";
import PublicHangoutOfferCard, { type FeedbackDraft } from "./PublicHangoutOfferCard";
import PublicHangoutsProfile from "./PublicHangoutsProfile";
import { HangoutButton } from "./PublicHangoutControls";
import { createPublicHangoutStyles } from "./styles";

type Props = { colors: ThemeColors; previewOnly?: boolean; isAdmin?: boolean };
type Tab = "Offers" | "Upcoming" | "Past" | "Profile";
type EditableProfile = Omit<PublicProfile, "userId" | "suspended" | "updatedAt" | "hearts">;
type Participant = { userId: string; displayName: string };

function emptyProfile(): EditableProfile {
  return {
    displayName: "",
    birthDate: "",
    city: "Toronto",
    languages: ["English"],
    interests: [],
    socialStyle: "balanced",
    maxSpend: 1000,
    dietaryNeeds: [],
    accessibilityNeeds: [],
    categories: CATEGORIES.filter((category) => category.id !== "wildcard").map((category) => category.id),
    regions: [...REGIONS],
    timeSlots: flattenTimeWindowRanking(DEFAULT_TIME_WINDOW_RANKING),
    excludedDates: [],
    emailOptIn: false,
    guidelinesAccepted: false,
    status: "active",
    gender: undefined,
    genderPreference: undefined,
    industry: "",
    relationshipStatus: undefined,
    activityLevel: undefined,
    educationLevel: undefined,
    alcohol: undefined,
    smoking: undefined,
    personalityType: "",
  };
}

export default function PublicHangoutsPanel({ colors, previewOnly = false, isAdmin = false }: Props) {
  const styles = useMemo(() => createPublicHangoutStyles(colors), [colors]);
  const queryClient = useQueryClient();
  const [catalog, setCatalog] = useState<PublicCatalog | null>(null);
  const [dashboard, setDashboard] = useState<MemberDashboard | null>(null);
  const [tab, setTab] = useState<Tab>("Offers");
  const [draft, setDraft] = useState<EditableProfile>(emptyProfile());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, FeedbackDraft>>({});
  const [eventParticipants, setEventParticipants] = useState<Record<string, Participant[]>>({});
  const [reportDrafts, setReportDrafts] = useState<Record<string, string>>({});
  const [reportedUsers, setReportedUsers] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextCatalog, nextDashboard] = await Promise.all([
        v3Request<PublicCatalog>("GET", "/catalog"),
        v3Request<MemberDashboard>("GET", "/me"),
      ]);
      setCatalog(nextCatalog);
      setDashboard(nextDashboard);

      if (nextDashboard.profile) {
        const {
          userId: _userId,
          suspended: _suspended,
          updatedAt: _updatedAt,
          hearts: _hearts,
          ...editableProfile
        } = nextDashboard.profile;
        setDraft(editableProfile);
      } else {
        setDraft(emptyProfile());
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Public Hangouts could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (action: () => Promise<unknown>, successMessage: string) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
      await load();
      void queryClient.invalidateQueries({ queryKey: ["public-hangouts", "me"] });
      setNotice(successMessage);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "That action could not be completed.",
      );
    } finally {
      setSaving(false);
    }
  };

  const updateProfileField = (
    field: keyof EditableProfile,
    value: EditableProfile[keyof EditableProfile],
  ) => {
    setDraft(current => ({ ...current, [field]: value } as EditableProfile));
  };

  const profilePayload = (status: EditableProfile["status"]): EditableProfile => ({
    displayName: draft.displayName,
    birthDate: draft.birthDate,
    city: "Toronto",
    languages: draft.languages.length ? [...draft.languages] : ["English"],
    interests: [...draft.interests],
    socialStyle: draft.socialStyle,
    maxSpend: typeof draft.maxSpend === "number" && draft.maxSpend > 0 ? draft.maxSpend : 1000,
    dietaryNeeds: [...draft.dietaryNeeds],
    accessibilityNeeds: [...draft.accessibilityNeeds],
    categories: [...draft.categories],
    regions: [...draft.regions],
    timeSlots: [...draft.timeSlots],
    excludedDates: [...draft.excludedDates],
    emailOptIn: draft.emailOptIn,
    guidelinesAccepted: draft.guidelinesAccepted,
    status,
    ...(draft.gender ? { gender: draft.gender } : {}),
    ...(draft.genderPreference ? { genderPreference: draft.genderPreference } : {}),
    ...(draft.industry?.trim() ? { industry: draft.industry.trim() } : {}),
    ...(draft.relationshipStatus ? { relationshipStatus: draft.relationshipStatus } : {}),
    ...(draft.activityLevel ? { activityLevel: draft.activityLevel } : {}),
    ...(draft.educationLevel ? { educationLevel: draft.educationLevel } : {}),
    ...(draft.alcohol ? { alcohol: draft.alcohol } : {}),
    ...(draft.smoking ? { smoking: draft.smoking } : {}),
    ...(draft.personalityType?.trim() ? { personalityType: draft.personalityType.trim() } : {}),
  });

  const saveProfile = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.birthDate)) {
      setError("Enter your birth date as YYYY-MM-DD.");
      return;
    }
    if (!draft.guidelinesAccepted || !draft.emailOptIn) {
      setError("Please accept the community guidelines and transactional event email notice.");
      return;
    }
    void runAction(
      () => v3Request("PUT", "/profile", profilePayload(draft.status)),
      "Your preferences are saved.",
    );
  };

  const respondToOffer = (offer: MemberOffer, action: "accept" | "decline" | "cancel") => {
    const message = action === "accept"
      ? "Invitation accepted. Your place may remain tentative until the group reaches five."
      : action === "decline"
        ? "Invitation declined."
        : "Your place was cancelled.";
    void runAction(
      () => v3Request("POST", `/offers/${offer.id}/respond`, { action }),
      message,
    );
  };

  const removeProfile = () => {
    Alert.alert(
      "Leave Public Hangouts?",
      "This permanently erases your public-hangout profile and related data. Private Hangouts are not affected.",
      [
        { text: "Keep my profile", style: "cancel" },
        {
          text: "Erase public data",
          style: "destructive",
          onPress: () => {
            void runAction(
              () => v3Request("DELETE", "/profile"),
              "Your Public Hangouts data was erased.",
            );
          },
        },
      ],
    );
  };

  const confirmBlock = (participant: Participant) => {
    Alert.alert(
      `Block ${participant.displayName}?`,
      "You will not be matched together again. They may be withdrawn from future shared bookings.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block participant",
          style: "destructive",
          onPress: () => {
            void runAction(
              () => v3Request("POST", "/blocks", { blockedUserId: participant.userId }),
              `${participant.displayName} is blocked.`,
            );
          },
        },
      ],
    );
  };

  const chooseParticipant = async (eventId: string, blockParticipant: boolean) => {
    try {
      const result = await v3Request<{ participants: Participant[] }>(
        "GET",
        `/events/${eventId}/participants`,
      );
      const options = (result.participants || []).map(participant => ({
        text: blockParticipant ? `Block ${participant.displayName}` : participant.displayName,
        onPress: () => {
          if (blockParticipant) {
            confirmBlock(participant);
          } else {
            setReportedUsers(current => ({ ...current, [eventId]: participant.userId }));
          }
        },
      }));
      Alert.alert(
        blockParticipant ? "Choose a participant to block" : "Choose who to report",
        "Only accepted, revealed participants are listed.",
        [...options, { text: "Cancel", style: "cancel" }],
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Participants are unavailable.",
      );
    }
  };

  const loadParticipantsForFeedback = async (eventId: string) => {
    try {
      const result = await v3Request<{ participants: Participant[] }>(
        "GET",
        `/events/${eventId}/participants`,
      );
      setEventParticipants(current => ({ ...current, [eventId]: result.participants || [] }));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Participants are unavailable.",
      );
    }
  };

  const submitFeedback = (offer: MemberOffer) => {
    const feedback = feedbackDrafts[offer.eventId] || {
      eventRating: 3 as const,
      venueRating: undefined,
      attendAgain: true,
      comment: "",
      badIncident: "",
      participantRatings: {},
    };
    void runAction(
      () => v3Request("POST", `/events/${offer.eventId}/feedback`, {
        eventRating: feedback.eventRating,
        ...(feedback.venueRating ? { venueRating: feedback.venueRating } : {}),
        enjoyed: feedback.eventRating >= 2,
        attendAgain: feedback.attendAgain,
        comment: feedback.comment,
        ...(feedback.badIncident.trim() ? { badIncident: feedback.badIncident.trim() } : {}),
        ...(Object.keys(feedback.participantRatings).length ? { participantRatings: feedback.participantRatings } : {}),
      }),
      "Thanks for sharing feedback.",
    );
  };

  const submitReport = (eventId: string) => {
    const message = (reportDrafts[eventId] || "").trim();
    if (!message) {
      setError("Add a short message before sending a report.");
      return;
    }
    void runAction(
      () => v3Request("POST", `/events/${eventId}/reports`, {
        message,
        ...(reportedUsers[eventId] ? { reportedUserId: reportedUsers[eventId] } : {}),
      }),
      "Your private report was sent.",
    );
  };

  const handleUnblock = (userId: string) => {
    void runAction(
      () => v3Request("DELETE", `/blocks/${encodeURIComponent(userId)}`),
      "Member unblocked.",
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <View style={styles.skeleton} />
        <View style={styles.skeletonShort} />
        <View style={styles.skeleton} />
        <Text style={styles.muted}>Loading your Public Hangouts…</Text>
      </View>
    );
  }

  if (error && !dashboard) {
    return (
      <View style={styles.loadingState}>
        <Text style={styles.title}>We could not reach Public Hangouts.</Text>
        <Text style={styles.muted}>{error}</Text>
        <HangoutButton label="Try again" onPress={() => void load()} colors={colors} />
      </View>
    );
  }

  const offers = (dashboard?.offers || []).filter(offer => {
    if (tab === "Past") return ["completed", "cancelled"].includes(offer.event.status) || ["declined", "expired", "cancelled"].includes(offer.status);
    if (tab === "Upcoming") return offer.status === "accepted" && ["confirmed", "offering"].includes(offer.event.status);
    return ["pending", "waitlisted"].includes(offer.status) && !["completed", "cancelled"].includes(offer.event.status);
  });

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      scrollEnabled={!isDragging}
    >
      <View style={styles.intro}>
        <Text style={styles.kicker}>PUBLIC HANGOUTS · TORONTO</Text>
        <Text style={styles.title}>Meet around something you enjoy.</Text>
        <Text style={styles.body}>
          A small group of 5–8 age-compatible adults. No swiping, no voting. Free pilot; pay your own disclosed venue costs.
        </Text>
        {dashboard?.profile ? (
          <View style={styles.notice}>
            <Text style={styles.sectionTitle}>Hearts: {dashboard.hearts ?? 3} / {catalog?.maxHearts ?? 3}</Text>
            <Text style={styles.muted}>
              Show up to keep your hearts and get priority for offers. Losing all 3 hearts pauses Public Hangouts access.
            </Text>
            {(dashboard.heartHistory || []).slice(0, 3).map(entry => (
              <Text key={entry.id} style={styles.muted}>
                {entry.delta > 0 ? `+${entry.delta}` : entry.delta} heart ({entry.reason.replace(/_/g, " ")}) — now {entry.heartsAfter}/3
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      {previewOnly && (
        <View style={styles.notice}>
          <Text style={styles.sectionTitle}>Private test · only your account</Text>
          <Text style={styles.body}>
            Participants and venues are fictional. No real reservations, payments or emails are made. Do not travel to a test event.
          </Text>
          <Text style={styles.muted}>Save your profile and preferences first, then create a test invitation to try accepting, declining or cancelling.</Text>
          {!!dashboard?.profile && (
            <HangoutButton
              label="Create test invitation"
              colors={colors}
              disabled={saving || dashboard.profile.status !== "active"}
              onPress={() => {
                setTab("Offers");
                void runAction(() => v3Request("POST", "/preview/offer", {}), "Your fictional test invitation is ready.");
              }}
            />
          )}
          {isAdmin && (
            <>
              <HangoutButton label="Open admin console" colors={colors} onPress={() => {
                const url = new URL("/public-hangouts/admin", publicHangoutsBase()).toString();
                void Linking.openURL(url).catch(() => setError("Could not open the admin console. Please try again."));
              }} />
              <Text style={styles.muted}>Your browser may ask you to sign in to Bridges again.</Text>
            </>
          )}
        </View>
      )}

      {error ? (
        <View accessibilityRole="alert" style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
          <HangoutButton
            label="Dismiss"
            onPress={() => setError("")}
            colors={colors}
            secondary
          />
        </View>
      ) : null}
      {notice ? (
        <View accessibilityRole="alert" style={styles.notice}>
          <Text style={styles.body}>{notice}</Text>
        </View>
      ) : null}

      <View style={styles.tabs}>
        {(["Offers", "Upcoming", "Past", "Profile"] as Tab[]).map(value => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            onPress={() => setTab(value)}
            style={[styles.tab, tab === value && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{value}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "Profile" ? (
        <PublicHangoutsProfile
          colors={colors}
          styles={styles}
          catalog={catalog}
          profile={draft}
          blocks={dashboard?.blocks || []}
          hasProfile={Boolean(dashboard?.profile)}
          saving={saving}
          onChange={updateProfileField}
          onDragStateChange={setIsDragging}
          onSave={saveProfile}
          onPause={() => void runAction(
            () => v3Request("PUT", "/profile", profilePayload("paused")),
            "Your profile is paused.",
          )}
          onResume={() => void runAction(
            () => v3Request("PUT", "/profile", profilePayload("active")),
            "You are participating again.",
          )}
          onLeave={removeProfile}
          onUnblock={handleUnblock}
        />
      ) : !dashboard?.profile ? (
        <View style={styles.empty}>
          <Text style={styles.cardTitle}>No profile yet</Text>
          <Text style={styles.body}>Set a few preferences, then invitations that fit can find you.</Text>
          <HangoutButton label="Set up my profile" onPress={() => setTab("Profile")} colors={colors} />
        </View>
      ) : offers.length ? (
        offers.map(offer => (
          <PublicHangoutOfferCard
            key={offer.id}
            offer={offer}
            colors={colors}
            styles={styles}
            saving={saving}
            feedback={feedbackDrafts[offer.eventId] || {
              eventRating: offer.submittedFeedback?.eventRating ?? 3,
              venueRating: offer.submittedFeedback?.venueRating,
              attendAgain: offer.submittedFeedback?.attendAgain ?? true,
              comment: offer.submittedFeedback?.comment ?? "",
              badIncident: offer.submittedFeedback?.badIncident ?? "",
              participantRatings: {},
            }}
            participants={eventParticipants[offer.eventId] || []}
            reportMessage={reportDrafts[offer.eventId] || ""}
            hasReportedParticipant={Boolean(reportedUsers[offer.eventId])}
            onRespond={respondToOffer}
            onFeedbackChange={patch => setFeedbackDrafts(current => ({
              ...current,
              [offer.eventId]: {
                ...(current[offer.eventId] || {
                  eventRating: offer.submittedFeedback?.eventRating ?? 3,
                  venueRating: offer.submittedFeedback?.venueRating,
                  attendAgain: offer.submittedFeedback?.attendAgain ?? true,
                  comment: offer.submittedFeedback?.comment ?? "",
                  badIncident: offer.submittedFeedback?.badIncident ?? "",
                  participantRatings: {},
                }),
                ...patch,
              },
            }))}
            onLoadParticipants={() => void loadParticipantsForFeedback(offer.eventId)}
            onFeedbackSubmit={submitFeedback}
            onReportChange={message => setReportDrafts(current => ({
              ...current,
              [offer.eventId]: message,
            }))}
            onReportSubmit={submitReport}
            onChooseParticipant={chooseParticipant}
            onCalendar={path => Linking.openURL(`${publicHangoutsBase()}${path}`)}
          />
        ))
      ) : (
        <View style={styles.empty}>
          <Text style={styles.cardTitle}>
            {tab === "Past" ? "No past hangouts yet" : "No invitations just yet"}
          </Text>
          <Text style={styles.body}>We’ll show an invitation here when a group fits. Nothing to swipe or vote on.</Text>
          <HangoutButton
            label="Review preferences"
            onPress={() => setTab("Profile")}
            colors={colors}
            secondary
          />
        </View>
      )}

      <View style={styles.footer}>
        <Text style={styles.muted}>
          Private Hangouts remain separate and unchanged. Public Hangouts uses only the preferences you share here.
        </Text>
      </View>
    </ScrollView>
  );
}
