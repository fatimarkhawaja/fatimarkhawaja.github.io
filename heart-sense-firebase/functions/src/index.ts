/**
 * HeartSense Smart Alerts Backend
 * Firebase Cloud Functions Entry Point
 *
 * This module provides the backend infrastructure for engagement-based
 * smart alerts in the HeartSense application.
 *
 * Features:
 * - User engagement tracking
 * - Push notification system via FCM
 * - Scheduled daily/weekly checks for inactive users
 * - Callable functions for frontend integration
 * - Real-time triggers for activity tracking
 */

import * as admin from "firebase-admin";
import { setGlobalOptions } from "firebase-functions";

// Initialize Firebase Admin SDK
admin.initializeApp();

// Set global options for all functions
setGlobalOptions({
  maxInstances: 10,
  region: "us-west1", // Closer to Stanford
});

// =============================================================================
// Scheduled Functions
// =============================================================================

export {
  dailyEngagementCheck,
  weeklyEngagementSummary,
  cleanupOldAlerts,
} from "./scheduled";

// =============================================================================
// Callable Functions (for frontend)
// =============================================================================

export {
  getEngagementStatus,
  getUserAlerts,
  markAlertRead,
  dismissUserAlert,
  updateAlertPreferences,
  registerFcmToken,
  getAlertPreferences,
} from "./callable";

// =============================================================================
// Firestore Triggers
// =============================================================================

export {
  onSymptomCreated,
  onActivityCreated,
  onWellbeingCreated,
  onUserCreated,
  onUserDeleted,
} from "./triggers";

// =============================================================================
// Health Check Endpoint
// =============================================================================

import { onRequest } from "firebase-functions/v2/https";

export const healthCheck = onRequest((req, res) => {
  res.json({
    status: "healthy",
    service: "HeartSense Smart Alerts",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
});
