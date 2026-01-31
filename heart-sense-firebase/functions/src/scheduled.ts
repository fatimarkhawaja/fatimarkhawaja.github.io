/**
 * Scheduled Functions Module
 * Handles periodic tasks for smart alerts
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { getInactiveUsers } from "./engagement";
import { sendBatchEngagementAlerts } from "./notifications";

const db = admin.firestore();

/**
 * Daily engagement check - runs every day at 10:00 AM UTC
 * Checks for inactive users and sends engagement alerts
 */
export const dailyEngagementCheck = functions.pubsub
  .schedule("0 10 * * *") // Every day at 10:00 AM UTC
  .timeZone("America/Los_Angeles") // Adjust to Pacific Time
  .onRun(async (context) => {
    console.log("Starting daily engagement check...");

    try {
      // Get all inactive users who should receive alerts
      const inactiveUsers = await getInactiveUsers();

      console.log(`Found ${inactiveUsers.length} inactive users to notify`);

      if (inactiveUsers.length === 0) {
        console.log("No inactive users to notify. Exiting.");
        return null;
      }

      // Send batch notifications
      const result = await sendBatchEngagementAlerts(inactiveUsers);

      // Log results
      console.log("Daily engagement check completed:", {
        totalUsers: inactiveUsers.length,
        successful: result.successful,
        failed: result.failed,
        skipped: result.skipped,
      });

      // Store run result for monitoring
      await db.collection("scheduledRunLogs").add({
        functionName: "dailyEngagementCheck",
        runAt: admin.firestore.FieldValue.serverTimestamp(),
        result: {
          totalUsers: inactiveUsers.length,
          ...result,
        },
      });

      return null;
    } catch (error) {
      console.error("Error in daily engagement check:", error);
      throw error;
    }
  });

/**
 * Weekly engagement summary - runs every Monday at 9:00 AM
 * Generates engagement statistics for monitoring
 */
export const weeklyEngagementSummary = functions.pubsub
  .schedule("0 9 * * 1") // Every Monday at 9:00 AM
  .timeZone("America/Los_Angeles")
  .onRun(async (context) => {
    console.log("Starting weekly engagement summary...");

    try {
      const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      // Get alert statistics for the past week
      const alertsSnapshot = await db
        .collection("smartAlerts")
        .where("createdAt", ">=", admin.firestore.Timestamp.fromDate(oneWeekAgo))
        .get();

      const stats = {
        totalAlerts: alertsSnapshot.size,
        byType: {} as Record<string, number>,
        byStatus: {} as Record<string, number>,
      };

      alertsSnapshot.docs.forEach((doc) => {
        const data = doc.data();
        stats.byType[data.alertType] = (stats.byType[data.alertType] || 0) + 1;
        stats.byStatus[data.status] = (stats.byStatus[data.status] || 0) + 1;
      });

      // Store summary
      await db.collection("engagementSummaries").add({
        weekStarting: admin.firestore.Timestamp.fromDate(oneWeekAgo),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        stats,
      });

      console.log("Weekly engagement summary completed:", stats);
      return null;
    } catch (error) {
      console.error("Error in weekly engagement summary:", error);
      throw error;
    }
  });

/**
 * Cleanup old alerts - runs daily at 3:00 AM
 * Removes dismissed alerts older than 30 days
 */
export const cleanupOldAlerts = functions.pubsub
  .schedule("0 3 * * *")
  .timeZone("America/Los_Angeles")
  .onRun(async (context) => {
    console.log("Starting cleanup of old alerts...");

    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      const oldAlertsSnapshot = await db
        .collection("smartAlerts")
        .where("status", "==", "dismissed")
        .where("dismissedAt", "<", admin.firestore.Timestamp.fromDate(thirtyDaysAgo))
        .limit(500) // Batch limit
        .get();

      if (oldAlertsSnapshot.empty) {
        console.log("No old alerts to clean up");
        return null;
      }

      const batch = db.batch();
      oldAlertsSnapshot.docs.forEach((doc) => {
        batch.delete(doc.ref);
      });

      await batch.commit();
      console.log(`Cleaned up ${oldAlertsSnapshot.size} old alerts`);

      return null;
    } catch (error) {
      console.error("Error cleaning up old alerts:", error);
      throw error;
    }
  });
