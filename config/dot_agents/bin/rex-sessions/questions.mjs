// a direct question to the human, which the calling agent neither sees nor answers.
const QUESTION_MS = 10 * 60 * 1000;

export function createAsker(connection, { timeout = QUESTION_MS } = {}) {
  // returns the chosen value, or `safe` whenever there is no clear choice.
  return async function ask({ message, choices, safe, signal }) {
    const capability = connection.clientCapabilities?.elicitation;
    if (!capability || (Object.keys(capability).length && !capability.form)) return safe;
    try {
      const reply = await connection.request('elicitation/create', {
        message,
        requestedSchema: {
          type: 'object',
          properties: { choice: { type: 'string', title: 'Choice', enum: choices, default: safe } },
          required: ['choice'],
        },
      }, { timeout, signal });
      return reply?.action === 'accept' && choices.includes(reply.content?.choice) ? reply.content.choice : safe;
    } catch { return safe; }
  };
}
