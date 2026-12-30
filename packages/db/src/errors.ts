/** Thrown when a change would leave a room without a game master. */
export class LastGmError extends Error {
  constructor() {
    super("A room must always have at least one game master");
    this.name = "LastGmError";
  }
}

/** Thrown when adding someone who already belongs to the room. */
export class MemberExistsError extends Error {
  constructor() {
    super("The user is already a member of the room");
    this.name = "MemberExistsError";
  }
}

/** Thrown when a change would leave the instance without an active administrator. */
export class LastAdminError extends Error {
  constructor() {
    super("The instance must keep at least one active administrator");
    this.name = "LastAdminError";
  }
}

/** Thrown when a room already has the most scenes it can hold. */
export class SceneLimitError extends Error {
  constructor() {
    super("The room already has the most scenes it can hold");
    this.name = "SceneLimitError";
  }
}
