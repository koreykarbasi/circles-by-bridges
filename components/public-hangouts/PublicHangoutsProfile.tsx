import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { ThemeColors } from "@/constants/colors";
import type { MemberDashboard, PublicCatalog, PublicProfile } from "@/lib/public-hangouts-api";
import { HangoutButton, PreferenceChoice, SmallButton } from "./PublicHangoutControls";
import type { PublicHangoutStyles } from "./styles";

type EditableProfile = Omit<PublicProfile, "userId" | "suspended" | "updatedAt" | "hearts">;
type RankedField = "categories" | "regions" | "timeSlots";
type Option = { id: string; label: string; detail?: string };

type Props = {
  colors: ThemeColors;
  styles: PublicHangoutStyles;
  catalog: PublicCatalog | null;
  profile: EditableProfile;
  blocks: MemberDashboard["blocks"];
  hasProfile: boolean;
  saving: boolean;
  onChange: (field: keyof EditableProfile, value: EditableProfile[keyof EditableProfile]) => void;
  onSave: () => void;
  onPause: () => void;
  onResume: () => void;
  onLeave: () => void;
  onUnblock: (userId: string) => void;
};

const REGION_FALLBACK = ["Downtown", "Midtown", "North York", "Scarborough", "Etobicoke"];
const DIET_FALLBACK = ["vegetarian", "vegan", "halal", "gluten-free", "nut-free"];
const ACCESS_FALLBACK = ["step-free", "accessible-washroom", "quiet-space"];

function pretty(value: string) {
  return value.replace(/-/g, " ").replace(/\b\w/g, character => character.toUpperCase());
}

function ProfileInput({
  label,
  value,
  onChange,
  styles,
  placeholder = "",
  numeric = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  styles: PublicHangoutStyles;
  placeholder?: string;
  numeric?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "numeric" : "default"}
        style={styles.input}
      />
    </View>
  );
}

function RankedPreferences({
  title,
  field,
  options,
  selected,
  detail,
  colors,
  styles,
  onToggle,
  onMove,
}: {
  title: string;
  field: RankedField;
  options: Option[];
  selected: string[];
  detail: string;
  colors: ThemeColors;
  styles: PublicHangoutStyles;
  onToggle: (field: RankedField, id: string) => void;
  onMove: (field: RankedField, index: number, direction: -1 | 1) => void;
}) {
  const includedOptions = selected
    .map(id => options.find(option => option.id === id))
    .filter((option): option is Option => Boolean(option));
  const excludedOptions = options.filter(option => !selected.includes(option.id));

  return (
    <View style={styles.preferenceSection}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.muted}>{detail}</Text>
      <Text style={styles.muted}>Rank is a preference, not hard unavailability.</Text>
      {includedOptions.length ? includedOptions.map((option, index) => (
        <View key={option.id} style={styles.rankRow}>
          <View style={styles.rankCopy}>
            <Text style={styles.rankLabel}>{index + 1}. {option.label}</Text>
            {option.detail ? <Text style={styles.muted}>{option.detail}</Text> : null}
          </View>
          <View style={styles.rankControls}>
            <SmallButton
              label="Up"
              onPress={() => onMove(field, index, -1)}
              colors={colors}
              disabled={index === 0}
            />
            <SmallButton
              label="Down"
              onPress={() => onMove(field, index, 1)}
              colors={colors}
              disabled={index === includedOptions.length - 1}
            />
            <SmallButton label="Exclude" onPress={() => onToggle(field, option.id)} colors={colors} />
          </View>
        </View>
      )) : (
        <View style={styles.emptyInline}>
          <Text style={styles.muted}>No choices included yet.</Text>
        </View>
      )}
      <View style={styles.excludedGroup}>
        <Text style={styles.label}>Excluded choices ({excludedOptions.length})</Text>
        <View style={styles.chips}>
          {excludedOptions.map(option => (
            <HangoutButton
              key={option.id}
              label={`Include ${option.label}`}
              onPress={() => onToggle(field, option.id)}
              colors={colors}
              secondary
            />
          ))}
          {!excludedOptions.length ? <Text style={styles.muted}>All choices are included.</Text> : null}
        </View>
      </View>
    </View>
  );
}

export default function PublicHangoutsProfile({
  colors,
  styles,
  catalog,
  profile,
  blocks,
  hasProfile,
  saving,
  onChange,
  onSave,
  onPause,
  onResume,
  onLeave,
  onUnblock,
}: Props) {
  const [showOptional, setShowOptional] = useState(false);
  const set = (field: keyof EditableProfile, value: EditableProfile[keyof EditableProfile]) => {
    onChange(field, value);
  };
  const toggleArray = (field: "dietaryNeeds" | "accessibilityNeeds", value: string) => {
    const current = profile[field];
    set(field, current.includes(value)
      ? current.filter(item => item !== value)
      : [...current, value]);
  };
  const toggleRank = (field: RankedField, id: string) => {
    const current = profile[field];
    set(field, current.includes(id)
      ? current.filter(value => value !== id)
      : [...current, id]);
  };
  const moveRank = (field: RankedField, index: number, direction: -1 | 1) => {
    const next = [...profile[field]];
    const destination = index + direction;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination], next[index]];
    set(field, next);
  };
  const categories: Option[] = (catalog?.categories || []).map(category => ({
    id: category.id,
    label: category.name,
    detail: category.examples.join(" · "),
  }));
  const regions: Option[] = (catalog?.regions || REGION_FALLBACK).map(region => ({
    id: region,
    label: region,
  }));
  const timeSlots: Option[] = (catalog?.timeSlots || []).map(slot => ({
    id: slot.id,
    label: slot.name,
  }));
  const dietaryOptions = catalog?.dietaryOptions || DIET_FALLBACK;
  const accessibilityOptions = catalog?.accessibilityOptions || ACCESS_FALLBACK;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>
        {hasProfile ? "Your public profile & preferences" : "A little about what works for you"}
      </Text>
      <Text style={styles.muted}>
        Adults 18+, with no upper age limit. Your preferences help make compatible groups; ranks are preferences, not hard unavailability.
      </Text>

      <ProfileInput
        label="Name shown to your group"
        value={profile.displayName}
        onChange={value => set("displayName", value)}
        styles={styles}
      />
      <ProfileInput
        label="Birth date · YYYY-MM-DD"
        value={profile.birthDate}
        onChange={value => set("birthDate", value)}
        placeholder="YYYY-MM-DD"
        styles={styles}
      />
      <ProfileInput
        label="Languages · comma separated"
        value={profile.languages.join(", ")}
        onChange={value => set("languages", value.split(",").map(item => item.trim()).filter(Boolean))}
        styles={styles}
      />
      <ProfileInput
        label="Interests · comma separated"
        value={profile.interests.join(", ")}
        onChange={value => set("interests", value.split(",").map(item => item.trim()).filter(Boolean))}
        styles={styles}
      />
      <ProfileInput
        label="Maximum spend ($)"
        value={String(profile.maxSpend)}
        onChange={value => set("maxSpend", Number(value) || 0)}
        numeric
        styles={styles}
      />

      <View style={styles.field}>
        <Text style={styles.label}>Social style</Text>
        <View style={styles.chips}>
          {(["quiet", "balanced", "outgoing"] as const).map(value => (
            <PreferenceChoice
              key={value}
              role="radio"
              label={pretty(value)}
              selected={profile.socialStyle === value}
              onPress={() => set("socialStyle", value)}
              styles={styles}
            />
          ))}
        </View>
      </View>

      <View style={styles.preferenceSection}>
        <HangoutButton
          label={showOptional ? "Hide optional compatibility preferences" : "Optional compatibility preferences"}
          onPress={() => setShowOptional(current => !current)}
          colors={colors}
          secondary
        />
        {showOptional ? (
          <View style={styles.field}>
            <Text style={styles.muted}>All fields below are optional. Filling them in helps us match more compatible groups.</Text>
            <View style={styles.field}>
              <Text style={styles.label}>Gender</Text>
              <View style={styles.chips}>
                {(["male", "female", "non_binary", "prefer_not_to_say"] as const).map(value => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={pretty(value.replace(/_/g, " "))}
                    selected={profile.gender === value}
                    onPress={() => set("gender", profile.gender === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Group gender preference</Text>
              <View style={styles.chips}>
                {([
                  ["any", "Any mix"],
                  ["balanced", "Balanced mix"],
                  ["same_gender", "Same gender"],
                ] as const).map(([value, label]) => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={label}
                    selected={profile.genderPreference === value}
                    onPress={() => set("genderPreference", profile.genderPreference === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <ProfileInput
              label="Industry (optional)"
              value={profile.industry || ""}
              onChange={value => set("industry", value)}
              placeholder="e.g. Tech, Healthcare, Arts"
              styles={styles}
            />
            <View style={styles.field}>
              <Text style={styles.label}>Relationship status</Text>
              <View style={styles.chips}>
                {(["single", "partnered", "married", "prefer_not_to_say"] as const).map(value => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={pretty(value.replace(/_/g, " "))}
                    selected={profile.relationshipStatus === value}
                    onPress={() => set("relationshipStatus", profile.relationshipStatus === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Activity level</Text>
              <View style={styles.chips}>
                {(["low", "moderate", "high"] as const).map(value => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={pretty(value)}
                    selected={profile.activityLevel === value}
                    onPress={() => set("activityLevel", profile.activityLevel === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Education level</Text>
              <View style={styles.chips}>
                {([
                  ["high_school", "High school"],
                  ["college", "College"],
                  ["bachelors", "Bachelor's"],
                  ["graduate", "Graduate"],
                  ["other", "Other"],
                ] as const).map(([value, label]) => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={label}
                    selected={profile.educationLevel === value}
                    onPress={() => set("educationLevel", profile.educationLevel === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Alcohol</Text>
              <View style={styles.chips}>
                {(["never", "socially", "often", "prefer_not_to_say"] as const).map(value => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={pretty(value.replace(/_/g, " "))}
                    selected={profile.alcohol === value}
                    onPress={() => set("alcohol", profile.alcohol === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Smoking</Text>
              <View style={styles.chips}>
                {(["none", "occasional", "regular", "prefer_not_to_say"] as const).map(value => (
                  <PreferenceChoice
                    key={value}
                    role="radio"
                    label={pretty(value.replace(/_/g, " "))}
                    selected={profile.smoking === value}
                    onPress={() => set("smoking", profile.smoking === value ? undefined : value)}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
            <ProfileInput
              label="Personality type (optional)"
              value={profile.personalityType || ""}
              onChange={value => set("personalityType", value)}
              placeholder="e.g. INTJ, ENFP"
              styles={styles}
            />
          </View>
        ) : null}
      </View>

      <RankedPreferences
        title="Activity categories"
        field="categories"
        options={categories}
        selected={profile.categories}
        detail="Wildcard is excluded by default. Include it only if you want wildcard activities considered."
        colors={colors}
        styles={styles}
        onToggle={toggleRank}
        onMove={moveRank}
      />
      <RankedPreferences
        title="Preferred regions"
        field="regions"
        options={regions}
        selected={profile.regions}
        detail="Include and rank the Toronto regions that work best for you."
        colors={colors}
        styles={styles}
        onToggle={toggleRank}
        onMove={moveRank}
      />
      <RankedPreferences
        title="Available time windows"
        field="timeSlots"
        options={timeSlots}
        selected={profile.timeSlots}
        detail="Choose and rank specific days and time windows. Excluded slots are not considered."
        colors={colors}
        styles={styles}
        onToggle={toggleRank}
        onMove={moveRank}
      />

      <View style={styles.field}>
        <Text style={styles.label}>Dietary needs</Text>
        <View style={styles.chips}>
          {dietaryOptions.map(value => (
            <PreferenceChoice
              key={value}
              label={pretty(value)}
              selected={profile.dietaryNeeds.includes(value)}
              onPress={() => toggleArray("dietaryNeeds", value)}
              styles={styles}
            />
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Accessibility needs</Text>
        <View style={styles.chips}>
          {accessibilityOptions.map(value => (
            <PreferenceChoice
              key={value}
              label={pretty(value)}
              selected={profile.accessibilityNeeds.includes(value)}
              onPress={() => toggleArray("accessibilityNeeds", value)}
              styles={styles}
            />
          ))}
        </View>
      </View>
      <ProfileInput
        label="Dates you cannot attend · comma separated YYYY-MM-DD"
        value={profile.excludedDates.join(", ")}
        onChange={value => set("excludedDates", value.split(",").map(item => item.trim()).filter(Boolean))}
        placeholder="YYYY-MM-DD"
        styles={styles}
      />

      <View style={styles.notice}>
        <Text style={styles.body}>
          Transactional event emails cover invitations, confirmations, reminders and safety updates. The pilot is free; you pay your own disclosed venue costs. Exact venue and time arrive at 8 am Toronto time on the event day.
        </Text>
      </View>
      <View style={styles.notice}>
        <Text style={styles.cardTitle}>Community and safety guidelines</Text>
        <Text style={styles.body}>
          Meet only at the confirmed public venue. Treat everyone respectfully; harassment,
          discrimination and unwanted contact are not allowed. Respect privacy, cancel promptly
          when plans change, and report concerns privately. Matching does not guarantee an invitation
          or compatibility. Contact local emergency services for immediate danger.
        </Text>
        <Text style={styles.muted}>
          Only your public profile is used for matching—not private contacts or notes. Other attendees
          do not see your birth date or private answers. Past event records expire after 90 days.
          You can erase public participation without deleting your Bridges account.
        </Text>
      </View>
      <PreferenceChoice
        label="I agree to transactional event emails"
        selected={profile.emailOptIn}
        onPress={() => set("emailOptIn", !profile.emailOptIn)}
        styles={styles}
      />
      <PreferenceChoice
        label="I accept the community guidelines"
        selected={profile.guidelinesAccepted}
        onPress={() => set("guidelinesAccepted", !profile.guidelinesAccepted)}
        styles={styles}
      />

      <View style={styles.actions}>
        <HangoutButton label="Save preferences" onPress={onSave} colors={colors} disabled={saving} />
        {profile.status === "active" ? (
          <HangoutButton label="Pause" onPress={onPause} colors={colors} secondary disabled={saving} />
        ) : null}
        {profile.status === "paused" ? (
          <HangoutButton label="Resume" onPress={onResume} colors={colors} disabled={saving} />
        ) : null}
        {hasProfile ? (
          <HangoutButton label="Leave & erase data" onPress={onLeave} colors={colors} danger disabled={saving} />
        ) : null}
      </View>

      {blocks.length ? (
        <View style={styles.subCard}>
          <Text style={styles.label}>Blocked participants</Text>
          {blocks.map(block => (
            <View key={block.userId} style={styles.actions}>
              <Text style={styles.body}>{block.displayName}</Text>
              <HangoutButton
                label="Unblock"
                onPress={() => onUnblock(block.userId)}
                colors={colors}
                secondary
                disabled={saving}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
