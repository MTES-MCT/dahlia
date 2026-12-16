// Max lengths of the memo recipient court fields, shared by the admin form
// (`maxLength`) and the Server Action (server-side validation).
export const COURT_FIELD_MAX_LENGTH = {
  courtName: 200,
  courtPresidency: 200,
  courtAddress: 500,
} as const;

export type CourtField = keyof typeof COURT_FIELD_MAX_LENGTH;
