/**
 * Firestore Triggers Module
 * Handles real-time database events for smart alerts
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { updateEngagementCache } from "./engagement";

const db = admin.firestore();

/**
 * Update engagement cache when a new symptom is logged
 */
export const onSymptomCreated = functions.firestore
  .document("symptoms/{symptomId}")
  .onCreate(async (snapshot, context) => {
    const symptomData = snapshot.data();
    const userId = symptomData.userId;

    if (!userId) {
      console.log("Symptom created without userId, skipping");
      return null;
    }

    console.log(`New symptom logged for user ${userId}`);

    try {
      // Update engagement cache
      await updateEngagementCache(userId);

      // Clear any pending engagement alerts since user is now active
      await clearPendingEngagementAlerts(userId);

      return null;
    } catch (error) {
      console.error("Error handling symptom creation:", error);
      return null;
    }
  });

/**
 * Update engagement cache when a new activity is logged
 */
export const onActivityCreated = functions.firestore
  .document("activities/{activityId}")
  .onCreate(async (snapshot, context) => {
    const activityData = snapshot.data();
    const userId = activityData.userId;

    if (!userId) {
      console.log("Activity created without userId, skipping");
      return null;
    }

    console.log(`New activity logged for user ${userId}`);

    try {
      await updateEngagementCache(userId);
      await clearPendingEngagementAlerts(userId);

      return null;
    } catch (error) {
      console.error("Error handling activity creation:", error);
      return null;
    }
  });

/**
 * Update engagement cache when wellbeing data is logged
 */
export const onWellbeingCreated = functions.firestore
  .document("wellbeing/{wellbeingId}")
  .onCreate(async (snapshot, context) => {
    const wellbeingData = snapshot.data();
    const userId = wellbeingData.userId;

    if (!userId) {
      console.log("Wellbeing entry created without userId, skipping");
      return null;
    }

    console.log(`New wellbeing entry for user ${userId}`);

    try {
      await updateEngagementCache(userId);
      await clearPendingEngagementAlerts(userId);

      return null;
    } catch (error) {
      console.error("Error handling wellbeing creation:", error);
      return null;
    }
  });

/**
 * Initialize default alert preferences when a new user is created
 */
export const onUserCreated = functions.auth.user().onCreate(async (user) => {
  console.log(`New user created: ${user.uid}`);

  try {
    // Create default alert preferences
    await db.collection("alertPreferences").doc(user.uid).set({
      userId: user.uid,
      enabled: true,
      engagementAlerts: true,
      inactivityThresholdDays: 2,
      quietHoursStart: "22:00",
      quietHoursEnd: "08:00",
      pushEnabled: false,
      emailEnabled: false,
      fcmToken: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Initialize engagement cache
    await db.collection("userEngagement").doc(user.uid).set({
      userId: user.uid,
      lastSymptomEntry: null,
      lastActivityEntry: null,
      lastWellbeingEntry: null,
      lastAnyEntry: null,
      daysSinceLastEntry: 0,
      isInactive: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    console.log(`Initialized alert preferences for user ${user.uid}`);
    return null;
  } catch (error) {
    console.error("Error initializing user preferences:", error);
    return null;
  }
});

/**
 * Clean up user data when account is deleted
 */
export const onUserDeleted = functions.auth.user().onDelete(async (user) => {
  console.log(`User deleted: ${user.uid}`);

  try {
    const batch = db.batch();

    // Delete alert preferences
    batch.delete(db.collection("alertPreferences").doc(user.uid));

    // Delete engagement cache
    batch.delete(db.collection("userEngagement").doc(user.uid));

    // Get and delete user's alerts
    const alertsSnapshot = await db
      .collection("smartAlerts")
      .where("userId", "==", user.uid)
      .get();

    alertsSnapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    await batch.commit();
    console.log(`Cleaned up data for deleted user ${user.uid}`);

    return null;
  } catch (error) {
    console.error("Error cleaning up user data:", error);
    return null;
  }
});

/**
 * Clear pending engagement alerts for a user who became active
 */
async function clearPendingEngagementAlerts(userId: string): Promise<void> {
  const pendingAlerts = await db
    .collection("smartAlerts")
    .where("userId", "==", userId)
    .where("alertType", "in", ["engagement_reminder", "inactivity_warning"])
    .where("status", "in", ["pending", "sent"])
    .get();

  if (pendingAlerts.empty) {
    return;
  }

  const batch = db.batch();
  pendingAlerts.docs.forEach((doc) => {
    batch.update(doc.ref, {
      status: "dismissed",
      dismissedAt: admin.firestore.FieldValue.serverTimestamp(),
      metadata: {
        ...doc.data().metadata,
        autoDismissed: true,
        reason: "user_became_active",
      },
    });
  });

  await batch.commit();
  console.log(`Auto-dismissed ${pendingAlerts.size} alerts for user ${userId}`);
}
