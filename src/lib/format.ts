const TIME_ZONE = "Asia/Dhaka";

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function formatDateTime(value: string | null | undefined): string {
  return value ? dateTimeFormat.format(new Date(value)) : "—";
}

export function formatDate(value: string | null | undefined): string {
  return value ? dateFormat.format(new Date(value)) : "—";
}

// Converts a <input type="datetime-local"> value (Dhaka time) to an ISO string.
export function dhakaLocalToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  return new Date(`${value}:00+06:00`).toISOString();
}

// Converts an ISO timestamp to a datetime-local value in Dhaka time.
export function isoToDhakaLocal(value: string | null | undefined): string {
  if (!value) return "";
  const shifted = new Date(new Date(value).getTime() + 6 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 16);
}

export function humanize(value: string): string {
  return value.replace(/[_.]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
