/**
 * Type definitions for HeartSense Smart Alerts Backend
 */

export interface UserEngagement {
  userId: string;
  lastSymptomEntry: Date | null;
  lastActivityEntry: Date | null;
  lastWellbeingEntry: Date | null;
  lastAnyEntry: Date | null;
  daysSinceLastEntry: number;
  isInactive: boolean;
  updatedAt: Date;
}

export interface SmartAlert {
  id?: string;
  userId: string;
  alertType: AlertType;
  title: string;
  message: string;
  priority: AlertPriority;
  status: AlertStatus;
  createdAt: Date;
  sentAt: Date | null;
  readAt: Date | null;
  dismissedAt: Date | null;
  metadata?: Record<string, unknown>;
}

export type AlertType =
  | "engagement_reminder"
  | "inactivity_warning"
  | "streak_celebration"
  | "research_reminder"
  | "health_insight";

export type AlertPriority = "low" | "medium" | "high";

export type AlertStatus = "pending" | "sent" | "read" | "dismissed";

export interface AlertPreferences {
  userId: string;
  enabled: boolean;
  engagementAlerts: boolean;
  inactivityThresholdDays: number;
  quietHoursStart: string; // HH:MM format
  quietHoursEnd: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  fcmToken: string | null;
  updatedAt: Date;
}

export interface NotificationPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface EngagementCheckResult {
  userId: string;
  shouldAlert: boolean;
  daysSinceLastEntry: number;
  alertType: AlertType | null;
  message: string | null;
}

export interface BatchNotificationResult {
  successful: number;
  failed: number;
  skipped: number;
  errors: string[];
}
