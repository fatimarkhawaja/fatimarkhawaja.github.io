/**
 * Push Notification Module
 * Handles sending notifications via Firebase Cloud Messaging
 */

import * as admin from "firebase-admin";
import {
  SmartAlert,
  AlertPreferences,
  NotificationPayload,
  BatchNotificationResult,
  AlertType,
  AlertPriority,
} from "./types";

const db = admin.firestore();

/**
 * Send a push notification to a specific user
 */
export async function sendPushNotification(
  userId: string,
  payload: NotificationPayload
): Promise<boolean> {
  try {
    // Get user's FCM token from preferences
    const prefsDoc = await db.collection("alertPreferences").doc(userId).get();

    if (!prefsDoc.exists) {
      console.log(`No alert preferences found for user ${userId}`);
      return false;
    }

    const prefs = prefsDoc.data() as AlertPreferences;

    if (!prefs.pushEnabled || !prefs.fcmToken) {
      console.log(`Push notifications disabled or no token for user ${userId}`);
      return false;
    }

    // Check quiet hours
    if (isQuietHours(prefs.quietHoursStart, prefs.quietHoursEnd)) {
      console.log(`Skipping notification for user ${userId} - quiet hours`);
      return false;
    }

    // Send the notification
    const message: admin.messaging.Message = {
      token: prefs.fcmToken,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: payload.data,
      android: {
        priority: "high",
        notification: {
          channelId: "smart_alerts",
          icon: "ic_heart",
          color: "#ea580c",
        },
      },
      apns: {
        payload: {
          aps: {
            alert: {
              title: payload.title,
              body: payload.body,
            },
            sound: "default",
            badge: 1,
          },
        },
      },
    };

    await admin.messaging().send(message);
    console.log(`Notification sent successfully to user ${userId}`);
    return true;
  } catch (error) {
    console.error(`Failed to send notification to user ${userId}:`, error);
    return false;
  }
}

/**
 * Check if current time is within quiet hours
 */
function isQuietHours(start: string, end: string): boolean {
  if (!start || !end) {
    return false;
  }

  const now = new Date();
  const currentHours = now.getHours();
  const currentMinutes = now.getMinutes();
  const currentTime = currentHours * 60 + currentMinutes;

  const [startHours, startMinutes] = start.split(":").map(Number);
  const [endHours, endMinutes] = end.split(":").map(Number);

  const startTime = startHours * 60 + startMinutes;
  const endTime = endHours * 60 + endMinutes;

  // Handle overnight quiet hours (e.g., 22:00 - 08:00)
  if (startTime > endTime) {
    return currentTime >= startTime || currentTime < endTime;
  }

  return currentTime >= startTime && currentTime < endTime;
}

/**
 * Create and store a smart alert
 */
export async function createSmartAlert(
  userId: string,
  alertType: AlertType,
  title: string,
  message: string,
  priority: AlertPriority = "medium",
  metadata?: Record<string, unknown>
): Promise<SmartAlert> {
  const alert: SmartAlert = {
    userId,
    alertType,
    title,
    message,
    priority,
    status: "pending",
    createdAt: new Date(),
    sentAt: null,
    readAt: null,
    dismissedAt: null,
    metadata,
  };

  const docRef = await db.collection("smartAlerts").add({
    ...alert,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { ...alert, id: docRef.id };
}

/**
 * Send engagement alert to a user
 */
export async function sendEngagementAlert(
  userId: string,
  daysSinceLastEntry: number,
  alertType: AlertType,
  customMessage?: string
): Promise<SmartAlert | null> {
  const title = getAlertTitle(alertType, daysSinceLastEntry);
  const message = customMessage ?? getAlertMessage(alertType, daysSinceLastEntry);

  // Create the alert record
  const alert = await createSmartAlert(
    userId,
    alertType,
    title,
    message,
    daysSinceLastEntry >= 7 ? "high" : "medium",
    { daysSinceLastEntry }
  );

  // Send push notification
  const sent = await sendPushNotification(userId, {
    title,
    body: message,
    data: {
      alertId: alert.id!,
      alertType,
      screen: "home",
    },
  });

  // Update alert status
  if (sent) {
    await db.collection("smartAlerts").doc(alert.id!).update({
      status: "sent",
      sentAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    alert.status = "sent";
    alert.sentAt = new Date();
  }

  return alert;
}

/**
 * Send batch notifications to multiple inactive users
 */
export async function sendBatchEngagementAlerts(
  users: Array<{
    userId: string;
    daysSinceLastEntry: number;
    alertType: AlertType;
    message: string | null;
  }>
): Promise<BatchNotificationResult> {
  const result: BatchNotificationResult = {
    successful: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  for (const user of users) {
    try {
      const alert = await sendEngagementAlert(
        user.userId,
        user.daysSinceLastEntry,
        user.alertType,
        user.message ?? undefined
      );

      if (alert?.status === "sent") {
        result.successful++;
      } else {
        result.skipped++;
      }
    } catch (error) {
      result.failed++;
      result.errors.push(`User ${user.userId}: ${error}`);
    }
  }

  return result;
}

/**
 * Get alert title based on type
 */
function getAlertTitle(alertType: AlertType, days: number): string {
  switch (alertType) {
    case "inactivity_warning":
      return "We Miss You!";
    case "engagement_reminder":
      return days === 2 ? "Quick Reminder" : "Time to Check In";
    case "streak_celebration":
      return "Amazing Streak!";
    case "research_reminder":
      return "Research Update";
    case "health_insight":
      return "Health Insight";
    default:
      return "HeartSense Alert";
  }
}

/**
 * Get alert message based on type
 */
function getAlertMessage(alertType: AlertType, days: number): string {
  switch (alertType) {
    case "inactivity_warning":
      return `It's been ${days} days since your last entry. Your consistent tracking helps us provide better insights for your health.`;
    case "engagement_reminder":
      return `You haven't logged any data in ${days} days. A quick check-in helps your care team support you better.`;
    case "research_reminder":
      return "Your participation in the study helps advance cardiac health research. Please log your daily activities.";
    default:
      return "Tap to open HeartSense and log your health data.";
  }
}

/**
 * Mark alert as read
 */
export async function markAlertAsRead(alertId: string): Promise<void> {
  await db.collection("smartAlerts").doc(alertId).update({
    status: "read",
    readAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

/**
 * Dismiss an alert
 */
export async function dismissAlert(alertId: string): Promise<void> {
  await db.collection("smartAlerts").doc(alertId).update({
    status: "dismissed",
    dismissedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

/**
 * Get pending alerts for a user
 */
export async function getPendingAlerts(userId: string): Promise<SmartAlert[]> {
  const snapshot = await db
    .collection("smartAlerts")
    .where("userId", "==", userId)
    .where("status", "in", ["pending", "sent"])
    .orderBy("createdAt", "desc")
    .limit(10)
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
    createdAt: doc.data().createdAt?.toDate(),
    sentAt: doc.data().sentAt?.toDate(),
    readAt: doc.data().readAt?.toDate(),
    dismissedAt: doc.data().dismissedAt?.toDate(),
  })) as SmartAlert[];
}
