// Mirrors the public.permissions table (seeded in the clubs_and_roles migration).
export const PERMISSIONS = {
  "club.profile.edit": { label: "Edit club profile and settings", delegable: false },
  "members.view": { label: "View member directory", delegable: true },
  "members.manage": { label: "Manage members", delegable: false },
  "applications.review": { label: "Review applications", delegable: true },
  "moderators.manage": { label: "Manage Moderators", delegable: false },
  "notices.manage": { label: "Manage notices", delegable: true },
  "chat.moderate": { label: "Moderate chat", delegable: true },
  "meetings.manage": { label: "Manage meetings", delegable: true },
  "tasks.manage": { label: "Manage tasks", delegable: true },
  "events.manage": { label: "Manage events", delegable: true },
  "events.checkin": { label: "Check in attendees", delegable: true },
  "certificates.manage": { label: "Manage certificates", delegable: false },
  "reports.view": { label: "View reports", delegable: true },
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;

export const DELEGABLE_PERMISSIONS = (Object.keys(PERMISSIONS) as PermissionCode[]).filter(
  (code) => PERMISSIONS[code].delegable,
);
