/**
 * Callable Functions Module
 * HTTP/Callable endpoints for frontend integration
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { getUserEngagement, updateEngagementCache } from "./engagement";
import {
  getPendingAlerts,
  markAlertAsRead,
  dismissAlert,
  createSmartAlert,
} from "./notifications";
import { AlertPreferences } from "./types";

const db = admin.firestore();

/**
 * Get user's engagement status
 * Returns days since last entry and activity breakdown
 */
export const getEngagementStatus = functions.https.onCall(
  async (data, context) => {
    // Verify authentication
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "User must be authenticated"
      );
    }

    const userId = context.auth.uid;

    try {
      const engagement = await getUserEngagement(userId);

      // Update cache for future quick access
      await updateEngagementCache(userId);

      return {
        success: true,
        data: {
          daysSinceLastEntry: engagement.daysSinceLastEntry,
          isInactive: engagement.isInactive,
          lastSymptomEntry: engagement.lastSymptomEntry?.toISOString() ?? null,
          lastActivityEntry: engagement.lastActivityEntry?.toISOString() ?? null,
          lastWellbeingEntry: engagement.lastWellbeingEntry?.toISOString() ?? null,
          lastAnyEntry: engagement.lastAnyEntry?.toISOString() ?? null,
        },
      };
    } catch (error) {
      console.error("Error getting engagement status:", error);
      throw new functions.https.HttpsError(
        "internal",
        "Failed to get engagement status"
      );
    }
  }
);

/**
 * Get user's pending alerts
 */
export const getUserAlerts = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      "unauthenticated",
      "User must be authenticated"
    );
  }

  const userId = context.auth.uid;

  try {
    const alerts = await getPendingAlerts(userId);

    return {
      success: true,
      data: alerts.map((alert) => ({
        ...alert,
        createdAt: alert.createdAt?.toISOString(),
        sentAt: alert.sentAt?.toISOString(),
        readAt: alert.readAt?.toISOString(),
        dismissedAt: alert.dismissedAt?.toISOString(),
      })),
    };
  } catch (error) {
    console.error("Error getting user alerts:", error);
    throw new functions.https.HttpsError(
      "internal",
      "Failed to get user alerts"
    );
  }
});

/**
 * Mark an alert as read
 */
export const markAlertRead = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      "unauthenticated",
      "User must be authenticated"
    );
  }

  const { alertId } = data;

  if (!alertId || typeof alertId !== "string") {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "Alert ID is required"
    );
  }

  try {
    // Verify the alert belongs to the user
    const alertDoc = await db.collection("smartAlerts").doc(alertId).get();
    if (!alertDoc.exists || alertDoc.data()?.userId !== context.auth.uid) {
      throw new functions.https.HttpsError(
        "permission-denied",
        "Alert not found or access denied"
      );
    }

    await markAlertAsRead(alertId);

    return { success: true };
  } catch (error) {
    if (error instanceof functions.https.HttpsError) {
      throw error;
    }
    console.error("Error marking alert as read:", error);
    throw new functions.https.HttpsError(
      "internal",
      "Failed to mark alert as read"
    );
  }
});

/**
 * Dismiss an alert
 */
export const dismissUserAlert = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "User must be authenticated"
      );
    }

    const { alertId } = data;

    if (!alertId || typeof alertId !== "string") {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "Alert ID is required"
      );
    }

    try {
      const alertDoc = await db.collection("smartAlerts").doc(alertId).get();
      if (!alertDoc.exists || alertDoc.data()?.userId !== context.auth.uid) {
        throw new functions.https.HttpsError(
          "permission-denied",
          "Alert not found or access denied"
        );
      }

      await dismissAlert(alertId);

      return { success: true };
    } catch (error) {
      if (error instanceof functions.https.HttpsError) {
        throw error;
      }
      console.error("Error dismissing alert:", error);
      throw new functions.https.HttpsError(
        "internal",
        "Failed to dismiss alert"
      );
    }
  }
);

/**
 * Update user's alert preferences
 */
export const updateAlertPreferences = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "User must be authenticated"
      );
    }

    const userId = context.auth.uid;
    const {
      enabled,
      engagementAlerts,
      inactivityThresholdDays,
      quietHoursStart,
      quietHoursEnd,
      pushEnabled,
      emailEnabled,
    } = data;

    try {
      const updateData: Partial<AlertPreferences> = {
        userId,
        updatedAt: new Date(),
      };

      // Only update fields that were provided
      if (typeof enabled === "boolean") updateData.enabled = enabled;
      if (typeof engagementAlerts === "boolean")
        updateData.engagementAlerts = engagementAlerts;
      if (typeof inactivityThresholdDays === "number")
        updateData.inactivityThresholdDays = inactivityThresholdDays;
      if (typeof quietHoursStart === "string")
        updateData.quietHoursStart = quietHoursStart;
      if (typeof quietHoursEnd === "string")
        updateData.quietHoursEnd = quietHoursEnd;
      if (typeof pushEnabled === "boolean") updateData.pushEnabled = pushEnabled;
      if (typeof emailEnabled === "boolean") updateData.emailEnabled = emailEnabled;

      await db
        .collection("alertPreferences")
        .doc(userId)
        .set(
          {
            ...updateData,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

      return { success: true };
    } catch (error) {
      console.error("Error updating alert preferences:", error);
      throw new functions.https.HttpsError(
        "internal",
        "Failed to update alert preferences"
      );
    }
  }
);

/**
 * Register FCM token for push notifications
 */
export const registerFcmToken = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "User must be authenticated"
      );
    }

    const { fcmToken } = data;

    if (!fcmToken || typeof fcmToken !== "string") {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "FCM token is required"
      );
    }

    const userId = context.auth.uid;

    try {
      await db.collection("alertPreferences").doc(userId).set(
        {
          userId,
          fcmToken,
          pushEnabled: true,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { success: true };
    } catch (error) {
      console.error("Error registering FCM token:", error);
      throw new functions.https.HttpsError(
        "internal",
        "Failed to register FCM token"
      );
    }
  }
);

/**
 * Get user's alert preferences
 */
export const getAlertPreferences = functions.https.onCall(
  async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "User must be authenticated"
      );
    }

    const userId = context.auth.uid;

    try {
      const prefsDoc = await db.collection("alertPreferences").doc(userId).get();

      if (!prefsDoc.exists) {
        // Return default preferences
        return {
          success: true,
          data: {
            userId,
            enabled: true,
            engagementAlerts: true,
            inactivityThresholdDays: 2,
            quietHoursStart: "22:00",
            quietHoursEnd: "08:00",
            pushEnabled: false,
            emailEnabled: false,
            fcmToken: null,
          },
        };
      }

      const prefs = prefsDoc.data() as AlertPreferences;

      return {
        success: true,
        data: {
          ...prefs,
          updatedAt: prefs.updatedAt?.toString(),
        },
      };
    } catch (error) {
      console.error("Error getting alert preferences:", error);
      throw new functions.https.HttpsError(
        "internal",
        "Failed to get alert preferences"
      );
    }
  }
);
