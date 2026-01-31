/**
 * User Engagement Tracking Module
 * Monitors user activity and calculates engagement metrics
 */

import * as admin from "firebase-admin";
import {
  UserEngagement,
  EngagementCheckResult,
  AlertType,
} from "./types";

const db = admin.firestore();

const INACTIVITY_THRESHOLD_DAYS = 2;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Get the most recent entry date from a collection for a user
 */
async function getLastEntryDate(
  collection: string,
  userId: string
): Promise<Date | null> {
  const snapshot = await db
    .collection(collection)
    .where("userId", "==", userId)
    .orderBy("occurredAt", "desc")
    .limit(1)
    .get();

  if (snapshot.empty) {
    return null;
  }

  const doc = snapshot.docs[0];
  const data = doc.data();

  if (data.occurredAt) {
    return data.occurredAt.toDate();
  }
  return null;
}

/**
 * Calculate days since a given date
 */
function daysSince(date: Date | null): number {
  if (!date) {
    return Infinity;
  }
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  return Math.floor(diffMs / MS_PER_DAY);
}

/**
 * Get engagement data for a specific user
 */
export async function getUserEngagement(
  userId: string
): Promise<UserEngagement> {
  const [lastSymptom, lastActivity, lastWellbeing] = await Promise.all([
    getLastEntryDate("symptoms", userId),
    getLastEntryDate("activities", userId),
    getLastEntryDate("wellbeing", userId),
  ]);

  // Find the most recent entry across all types
  const dates = [lastSymptom, lastActivity, lastWellbeing].filter(
    (d): d is Date => d !== null
  );
  const lastAnyEntry = dates.length > 0
    ? new Date(Math.max(...dates.map((d) => d.getTime())))
    : null;

  const daysSinceLastEntry = daysSince(lastAnyEntry);

  return {
    userId,
    lastSymptomEntry: lastSymptom,
    lastActivityEntry: lastActivity,
    lastWellbeingEntry: lastWellbeing,
    lastAnyEntry,
    daysSinceLastEntry,
    isInactive: daysSinceLastEntry >= INACTIVITY_THRESHOLD_DAYS,
    updatedAt: new Date(),
  };
}

/**
 * Check if a user should receive an engagement alert
 */
export async function checkUserEngagement(
  userId: string,
  customThreshold?: number
): Promise<EngagementCheckResult> {
  const threshold = customThreshold ?? INACTIVITY_THRESHOLD_DAYS;
  const engagement = await getUserEngagement(userId);

  if (!engagement.isInactive || engagement.daysSinceLastEntry < threshold) {
    return {
      userId,
      shouldAlert: false,
      daysSinceLastEntry: engagement.daysSinceLastEntry,
      alertType: null,
      message: null,
    };
  }

  // Determine alert type and message based on inactivity duration
  let alertType: AlertType;
  let message: string;

  if (engagement.daysSinceLastEntry >= 7) {
    alertType = "inactivity_warning";
    message = `We miss you! It's been ${engagement.daysSinceLastEntry} days since your last check-in. Regular tracking helps us understand your health better.`;
  } else if (engagement.daysSinceLastEntry >= 4) {
    alertType = "engagement_reminder";
    message = `Hey there! You haven't logged any data in ${engagement.daysSinceLastEntry} days. A quick update helps your care team support you better.`;
  } else {
    alertType = "engagement_reminder";
    message = `Reminder: You haven't logged symptoms or activities in ${engagement.daysSinceLastEntry} days. Consistent tracking improves your health insights.`;
  }

  return {
    userId,
    shouldAlert: true,
    daysSinceLastEntry: engagement.daysSinceLastEntry,
    alertType,
    message,
  };
}

/**
 * Get all users who are inactive and should receive alerts
 */
export async function getInactiveUsers(
  thresholdDays: number = INACTIVITY_THRESHOLD_DAYS
): Promise<EngagementCheckResult[]> {
  // Get all users with alert preferences enabled
  const prefsSnapshot = await db
    .collection("alertPreferences")
    .where("enabled", "==", true)
    .where("engagementAlerts", "==", true)
    .get();

  const results: EngagementCheckResult[] = [];

  for (const doc of prefsSnapshot.docs) {
    const prefs = doc.data();
    const userId = prefs.userId;

    // Use user's custom threshold if set, otherwise use default
    const userThreshold = prefs.inactivityThresholdDays ?? thresholdDays;

    const checkResult = await checkUserEngagement(userId, userThreshold);

    if (checkResult.shouldAlert) {
      // Check if we already sent an alert today
      const existingAlert = await hasRecentAlert(userId);
      if (!existingAlert) {
        results.push(checkResult);
      }
    }
  }

  return results;
}

/**
 * Check if user has received an alert in the last 24 hours
 */
async function hasRecentAlert(userId: string): Promise<boolean> {
  const oneDayAgo = new Date(Date.now() - MS_PER_DAY);

  const snapshot = await db
    .collection("smartAlerts")
    .where("userId", "==", userId)
    .where("alertType", "in", ["engagement_reminder", "inactivity_warning"])
    .where("createdAt", ">=", admin.firestore.Timestamp.fromDate(oneDayAgo))
    .limit(1)
    .get();

  return !snapshot.empty;
}

/**
 * Update engagement cache for a user
 */
export async function updateEngagementCache(userId: string): Promise<void> {
  const engagement = await getUserEngagement(userId);

  await db.collection("userEngagement").doc(userId).set({
    ...engagement,
    lastSymptomEntry: engagement.lastSymptomEntry
      ? admin.firestore.Timestamp.fromDate(engagement.lastSymptomEntry)
      : null,
    lastActivityEntry: engagement.lastActivityEntry
      ? admin.firestore.Timestamp.fromDate(engagement.lastActivityEntry)
      : null,
    lastWellbeingEntry: engagement.lastWellbeingEntry
      ? admin.firestore.Timestamp.fromDate(engagement.lastWellbeingEntry)
      : null,
    lastAnyEntry: engagement.lastAnyEntry
      ? admin.firestore.Timestamp.fromDate(engagement.lastAnyEntry)
      : null,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}
